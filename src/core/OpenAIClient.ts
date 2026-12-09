import type { StreamRequest } from "./AnthropicClient";
import { formatApiError, sendWithRetry } from "./http";
import type { ConversationMessage, EffortLevel, StreamEvent, ToolDefinition } from "./types";

/**
 * OpenAI Chat Completions client (OpenAI, Gemini's OpenAI-compatible API,
 * DeepSeek, OpenRouter, local servers). It speaks the same interface as
 * streamMessage: Anthropic-shaped messages in, Anthropic-shaped stream events
 * out, so the agent loop, transcript and history stay format-agnostic.
 */

type ChatMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: ChatToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };

interface ChatToolCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
  [extra: string]: unknown;
}

interface ChunkToolCall {
  index?: number;
  id?: string;
  function?: { name?: string; arguments?: string };
  [extra: string]: unknown;
}

interface Chunk {
  choices?: { delta?: { content?: string | null; tool_calls?: ChunkToolCall[] }; finish_reason?: string | null }[];
  error?: { message?: string; type?: string; status?: string; code?: unknown };
}

function chatUrl(baseUrl: string, path: string): string {
  return `${baseUrl.trim().replace(/\/+$/, "")}/${path}`;
}

/** Claudian's five effort levels onto the three most OpenAI-compatible APIs take. */
export function reasoningEffort(effort: EffortLevel): "low" | "medium" | "high" {
  return effort === "low" || effort === "medium" ? effort : "high";
}

/**
 * Gemini rejects a tool call in the history that has no thought signature,
 * which is every call another model made before a mid-conversation switch.
 * This is the placeholder Google documents for such calls.
 */
const GEMINI_PLACEHOLDER_SIGNATURE = { extra_content: { google: { thought_signature: "skip_thought_signature_validator" } } };

export function isGeminiUrl(baseUrl: string): boolean {
  return /generativelanguage\.googleapis\.com/i.test(baseUrl);
}

/**
 * Converts the conversation to Chat Completions messages. Tool results,
 * which Anthropic carries inside a user message, become "tool" messages that
 * follow the assistant's tool calls; a tool call's providerData (Gemini's
 * thought signature) is sent back on the call as the API requires.
 */
export function toChatMessages(system: string, messages: ConversationMessage[], gemini = false): ChatMessage[] {
  const out: ChatMessage[] = [];
  if (system.trim()) out.push({ role: "system", content: system });
  for (const msg of messages) {
    if (msg.role === "assistant") {
      const text = msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
      const calls: ChatToolCall[] = msg.content.flatMap((b) =>
        b.type === "tool_use"
          ? [
              {
                id: b.id,
                type: "function" as const,
                function: { name: b.name, arguments: JSON.stringify(b.input ?? {}) },
                ...(b.providerData ?? (gemini ? GEMINI_PLACEHOLDER_SIGNATURE : {})),
              },
            ]
          : [],
      );
      out.push(calls.length > 0 ? { role: "assistant", content: text || null, tool_calls: calls } : { role: "assistant", content: text });
      continue;
    }
    for (const block of msg.content) {
      if (block.type === "tool_result") {
        out.push({ role: "tool", tool_call_id: block.tool_use_id, content: block.is_error ? `Error: ${block.content}` : block.content });
      }
    }
    const text = msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n\n");
    if (text) out.push({ role: "user", content: text });
  }
  return out;
}

function toChatTools(tools: ToolDefinition[]) {
  return tools.map((t) => ({
    type: "function",
    function: { name: t.name, description: t.description, parameters: t.input_schema },
  }));
}

function post(req: StreamRequest, withEffort: boolean): Promise<Response> {
  const body: Record<string, unknown> = {
    model: req.model,
    messages: toChatMessages(req.system, req.messages, isGeminiUrl(req.baseUrl)),
    stream: true,
  };
  if (req.tools.length > 0) body.tools = toChatTools(req.tools);
  // 0 = automatic: leave the length to the model rather than guess a cap.
  if (req.maxTokens > 0) body.max_tokens = req.maxTokens;
  if (withEffort) body.reasoning_effort = reasoningEffort(req.effort);
  return sendWithRetry(
    () =>
      fetch(chatUrl(req.baseUrl, "chat/completions"), {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${req.apiKey}` },
        body: JSON.stringify(body),
        signal: req.signal,
      }),
    req.signal,
  );
}

export async function* streamChatCompletion(req: StreamRequest): AsyncGenerator<StreamEvent> {
  let response = await post(req, true);
  // Not every compatible server knows reasoning_effort; retry once without it.
  if (response.status === 400) {
    const body = await response.clone().text().catch(() => "");
    if (/reasoning/i.test(body)) response = await post(req, false);
  }
  if (!response.ok || !response.body) {
    const body = await response.text().catch(() => "");
    throw new Error(formatApiError(response.status, body));
  }
  yield* translateChunks(readChunks(response.body));
}

/**
 * Turns Chat Completions chunks into Anthropic stream events. Text and each
 * tool call become content blocks in arrival order. Gemini sends a tool call
 * whole, without the `index` field OpenAI uses to stitch partial calls, and
 * ends with finish_reason "stop" even after calling tools, so a call is
 * matched by index, else by a new id, else continues the last one, and any
 * tool call means stop_reason "tool_use".
 */
export async function* translateChunks(chunks: AsyncIterable<Chunk>): AsyncGenerator<StreamEvent> {
  let next = 0;
  let open: { index: number; kind: "text" | "tool" } | null = null;
  const toolBlocks = new Map<string, number>();
  let lastTool: number | null = null;
  let sawTool = false;
  let finish: string | null = null;

  function* close(): Generator<StreamEvent> {
    if (open) yield { type: "content_block_stop", index: open.index };
    open = null;
  }

  for await (const chunk of chunks) {
    if (chunk.error) {
      yield* close();
      yield {
        type: "error",
        error: { type: chunk.error.type ?? chunk.error.status ?? "api_error", message: chunk.error.message ?? "" },
      };
      return;
    }
    const choice = chunk.choices?.[0];
    if (!choice) continue;
    const delta = choice.delta ?? {};
    if (typeof delta.content === "string" && delta.content) {
      if (open?.kind !== "text") {
        yield* close();
        open = { index: next++, kind: "text" };
        yield { type: "content_block_start", index: open.index, content_block: { type: "text", text: "" } };
      }
      yield { type: "content_block_delta", index: open.index, delta: { type: "text_delta", text: delta.content } };
    }
    for (const call of delta.tool_calls ?? []) {
      const key = call.index !== undefined ? `i${call.index}` : call.id ? `id:${call.id}` : null;
      let index: number | undefined = key !== null ? toolBlocks.get(key) : (lastTool ?? undefined);
      if (index === undefined) {
        yield* close();
        index = next++;
        if (key !== null) toolBlocks.set(key, index);
        const extra = extraFields(call);
        const { id, function: fn } = call;
        const block: { type: string; [k: string]: unknown } = {
          type: "tool_use",
          id: id ?? `call_${index}`,
          name: fn?.name ?? "",
        };
        if (Object.keys(extra).length > 0) block.provider_data = extra;
        open = { index, kind: "tool" };
        sawTool = true;
        yield { type: "content_block_start", index, content_block: block };
      }
      lastTool = index;
      const args = call.function?.arguments;
      if (args) yield { type: "content_block_delta", index, delta: { type: "input_json_delta", partial_json: args } };
    }
    if (choice.finish_reason) finish = choice.finish_reason;
  }
  yield* close();
  const stopReason = finish === "length" ? "max_tokens" : sawTool ? "tool_use" : "end_turn";
  yield { type: "message_delta", delta: { stop_reason: stopReason } };
  yield { type: "message_stop" };
}

/** A chunk's tool-call fields beyond the standard ones, e.g. Gemini's extra_content. */
function extraFields(call: ChunkToolCall): Record<string, unknown> {
  const standard = new Set(["index", "id", "type", "function"]);
  return Object.fromEntries(Object.entries(call).filter(([key]) => !standard.has(key)));
}

async function* readChunks(body: ReadableStream<Uint8Array>): AsyncGenerator<Chunk> {
  const reader = body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");
      let sep: number;
      while ((sep = buffer.indexOf("\n\n")) !== -1) {
        const chunk = parseData(buffer.slice(0, sep));
        buffer = buffer.slice(sep + 2);
        if (chunk) yield chunk;
      }
    }
    const tail = parseData(buffer);
    if (tail) yield tail;
  } finally {
    reader.releaseLock();
  }
}

function parseData(raw: string): Chunk | null {
  const data = raw
    .split("\n")
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trimStart())
    .join("\n");
  if (!data || data === "[DONE]") return null;
  try {
    return JSON.parse(data) as Chunk;
  } catch {
    return null;
  }
}

/** Model kinds a chat request cannot use (speech, images, embeddings, ...). */
const NON_CHAT_MODEL = /embed|tts|image|audio|live|transcri|whisper|dall-e|moderation|robotics|computer-use|banana|lyria|veo|imagen|genie|aqa|deep-research/i;

/** GET {baseUrl}/models, chat models only, with Gemini's "models/" prefix removed. */
export async function fetchChatModels(opts: { apiKey: string; baseUrl: string; signal?: AbortSignal }): Promise<string[]> {
  const response = await fetch(chatUrl(opts.baseUrl, "models"), {
    method: "GET",
    headers: { authorization: `Bearer ${opts.apiKey}` },
    signal: opts.signal,
  });
  const bodyText = await response.text().catch(() => "");
  if (!response.ok) throw new Error(formatApiError(response.status, bodyText));
  let list: unknown;
  try {
    list = (JSON.parse(bodyText) as { data?: unknown }).data;
  } catch {
    list = null;
  }
  if (!Array.isArray(list)) throw new Error(formatApiError(response.status, bodyText));
  const ids: string[] = [];
  for (const entry of list as { id?: unknown }[]) {
    const id = typeof entry?.id === "string" ? entry.id.replace(/^models\//, "").trim() : "";
    if (id && !NON_CHAT_MODEL.test(id) && !ids.includes(id)) ids.push(id);
  }
  return ids;
}
