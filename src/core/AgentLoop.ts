import { t } from "@/i18n";

import { AUTO_MAX_TOKENS, streamMessage } from "./AnthropicClient";
import { sleep } from "./http";
import { buildResumeBlock } from "./noteContext";
import { streamChatCompletion } from "./OpenAIClient";
import { activeConnection } from "./providers";
import type {
  AgentEvent,
  AgentSettings,
  ContentBlock,
  ConversationMessage,
  RegisteredTool,
  ToolUseBlock,
} from "./types";

const MAX_TOOL_RESULT_CHARS = 20_000;
/** Automatic reconnects per send after a dropped connection. */
export const MAX_AUTO_RESUMES = 2;
const RESUME_DELAY_MS = 1500;

interface PendingBlock {
  index: number;
  type: "text" | "tool_use";
  text: string;
  toolId?: string;
  toolName?: string;
  providerData?: Record<string, unknown>;
  partialJson: string;
}

/**
 * Runs the tool-use agentic loop against the Anthropic Messages API:
 * stream a turn, execute any requested tools, feed results back, repeat
 * until the model stops asking for tools or the iteration cap is hit.
 * Emits AgentEvent as it goes so the UI can render incrementally.
 */
export async function* runAgentLoop(
  history: ConversationMessage[],
  tools: Map<string, RegisteredTool>,
  settings: AgentSettings,
  signal: AbortSignal,
): AsyncGenerator<AgentEvent> {
  const messages: ConversationMessage[] = [...history];
  const toolDefinitions = Array.from(tools.values()).map((t) => t.definition);
  const connection = activeConnection(settings);
  const stream = connection.format === "openai" ? streamChatCompletion : streamMessage;

  let resumes = 0;
  for (let iteration = 0; iteration < settings.maxIterations; iteration++) {
    if (signal.aborted) return;

    const blocks = new Map<number, PendingBlock>();
    let stopReason: string | null = null;

    try {
      for await (const event of stream({
        apiKey: connection.apiKey,
        baseUrl: connection.baseUrl,
        model: connection.model,
        effort: settings.effort,
        system: settings.systemPrompt,
        messages,
        tools: toolDefinitions,
        maxTokens: settings.maxOutputTokens,
        signal,
      })) {
        switch (event.type) {
          case "content_block_start": {
            const cb = event.content_block;
            if (cb.type === "text") {
              blocks.set(event.index, {
                index: event.index,
                type: "text",
                text: typeof cb.text === "string" ? cb.text : "",
                partialJson: "",
              });
            } else if (cb.type === "tool_use" && typeof cb.id === "string" && typeof cb.name === "string") {
              blocks.set(event.index, {
                index: event.index,
                type: "tool_use",
                text: "",
                toolId: cb.id,
                toolName: cb.name,
                providerData: isRecord(cb.provider_data) ? cb.provider_data : undefined,
                partialJson: "",
              });
              yield { type: "tool_use_start", id: cb.id, name: cb.name };
            }
            // Other block types (e.g. "thinking", "redacted_thinking", or
            // vendor-specific reasoning blocks from third-party endpoints)
            // are intentionally left unregistered — their deltas are then
            // no-ops below, and they never contaminate the persisted
            // conversation as bogus tool calls.
            break;
          }
          case "content_block_delta": {
            const pending = blocks.get(event.index);
            if (!pending) break;
            if (event.delta.type === "text_delta") {
              pending.text += event.delta.text;
              yield { type: "text_delta", text: event.delta.text };
            } else if (event.delta.type === "input_json_delta") {
              pending.partialJson += event.delta.partial_json;
            }
            break;
          }
          case "message_delta": {
            stopReason = event.delta.stop_reason;
            break;
          }
          case "error": {
            const detail = event.error.message || event.error.type || t().agent.unknownApiError;
            const showType = event.error.type && event.error.type !== detail;
            const partial = salvageText(blocks);
            if (partial.length > 0) {
              const message: ConversationMessage = { role: "assistant", content: partial };
              messages.push(message);
              yield { type: "turn_complete", message };
            }
            yield { type: "error", message: `${detail}${showType ? ` (${event.error.type})` : ""}` };
            yield { type: "done", messages };
            return;
          }
          default:
            break;
        }
      }
    } catch (err) {
      // Keep what already streamed (text only; a half-sent tool call is
      // unusable) and every earlier step of this turn, so the transcript and
      // history match what was shown and "continue" has something to go on.
      const partial = salvageText(blocks);
      if (partial.length > 0) {
        const message: ConversationMessage = { role: "assistant", content: partial };
        messages.push(message);
        yield { type: "turn_complete", message };
      }
      // A dropped connection (not Stop, not an API error) is retried on its
      // own: the same request again if nothing arrived, otherwise a hidden
      // "continue" so the reply picks up where it was cut off.
      if (!signal.aborted && isNetworkError(err) && resumes < MAX_AUTO_RESUMES) {
        resumes++;
        if (partial.length > 0) messages.push({ role: "user", content: [buildResumeBlock()] });
        yield { type: "notice", message: t().agent.resuming(resumes, MAX_AUTO_RESUMES) };
        if (await sleep(RESUME_DELAY_MS, signal)) {
          iteration--; // a retry is not another tool round
          continue;
        }
      }
      if (!signal.aborted) yield { type: "error", message: describeError(err) };
      yield { type: "done", messages };
      return;
    }

    if (stopReason === "max_tokens") {
      // Cut off mid-reply. A tool call cut off with it has incomplete input
      // and no result to pair with it, which the next request would reject,
      // so only the text is kept.
      const message: ConversationMessage = { role: "assistant", content: salvageText(blocks) };
      if (message.content.length > 0) {
        messages.push(message);
        yield { type: "turn_complete", message };
      }
      yield { type: "error", message: t().agent.maxTokensReached(settings.maxOutputTokens > 0 ? settings.maxOutputTokens : AUTO_MAX_TOKENS) };
      yield { type: "done", messages };
      return;
    }

    const assistantContent: ContentBlock[] = [];
    const toolUses: ToolUseBlock[] = [];
    for (const pending of Array.from(blocks.values()).sort((a, b) => a.index - b.index)) {
      if (pending.type === "text") {
        if (pending.text.length > 0) {
          assistantContent.push({ type: "text", text: pending.text });
        }
      } else {
        const input = parseToolInput(pending.partialJson);
        const toolUse: ToolUseBlock = {
          type: "tool_use",
          id: pending.toolId!,
          name: pending.toolName!,
          input,
        };
        if (pending.providerData) toolUse.providerData = pending.providerData;
        assistantContent.push(toolUse);
        toolUses.push(toolUse);
        yield { type: "tool_use_input", id: toolUse.id, input };
      }
    }

    const assistantMessage: ConversationMessage = { role: "assistant", content: assistantContent };
    messages.push(assistantMessage);
    yield { type: "turn_complete", message: assistantMessage };

    if (stopReason !== "tool_use" || toolUses.length === 0) {
      yield { type: "done", messages };
      return;
    }

    if (signal.aborted) return;

    const resultBlocks: ContentBlock[] = [];
    for (const call of toolUses) {
      const tool = tools.get(call.name);
      const result = tool
        ? await tool.execute(call.input).catch((err) => ({
            content: err instanceof Error ? err.message : String(err),
            isError: true,
          }))
        : { content: `Unknown tool: ${call.name}`, isError: true };

      const content = truncate(result.content);
      resultBlocks.push({
        type: "tool_result",
        tool_use_id: call.id,
        content,
        is_error: result.isError,
      });
      yield { type: "tool_result", id: call.id, result: { content, isError: result.isError } };
    }

    messages.push({ role: "user", content: resultBlocks });
  }

  yield {
    type: "error",
    message: t().agent.maxIterationsReached(settings.maxIterations),
  };
  yield { type: "done", messages };
}

function salvageText(blocks: Map<number, PendingBlock>): ContentBlock[] {
  return Array.from(blocks.values())
    .filter((b) => b.type === "text" && b.text.length > 0)
    .sort((a, b) => a.index - b.index)
    .map((b) => ({ type: "text", text: b.text }));
}

/**
 * WebKit reports any dropped or refused connection as a bare "Load failed"
 * (Chromium: "Failed to fetch"), which says nothing useful on a phone.
 */
export function describeError(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  return isNetworkError(err) ? t().agent.networkError(message) : message;
}

function isNetworkError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return /^(Load failed|Failed to fetch|NetworkError\b|network connection was lost)/i.test(message);
}

function parseToolInput(partialJson: string): unknown {
  if (!partialJson.trim()) return {};
  try {
    return JSON.parse(partialJson);
  } catch {
    return {};
  }
}

function truncate(content: string): string {
  if (content.length <= MAX_TOOL_RESULT_CHARS) return content;
  return (
    content.slice(0, MAX_TOOL_RESULT_CHARS) +
    `\n\n[truncated — ${content.length - MAX_TOOL_RESULT_CHARS} more characters omitted]`
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
