import { reasoningEffort, toChatMessages, translateChunks } from "@/core/OpenAIClient";
import type { StreamEvent } from "@/core/types";

async function* from<T>(items: T[]): AsyncGenerator<T> {
  for (const item of items) yield item;
}

async function collect(chunks: object[]): Promise<StreamEvent[]> {
  const out: StreamEvent[] = [];
  for await (const event of translateChunks(from(chunks))) out.push(event);
  return out;
}

describe("toChatMessages", () => {
  it("turns tool results into tool messages and sends provider data back on the call", () => {
    const out = toChatMessages("Be brief.", [
      { role: "user", content: [{ type: "text", text: "Read a.md" }] },
      {
        role: "assistant",
        content: [
          { type: "text", text: "Reading." },
          { type: "tool_use", id: "c1", name: "read_note", input: { path: "a.md" }, providerData: { extra_content: { google: { thought_signature: "sig" } } } },
        ],
      },
      { role: "user", content: [{ type: "tool_result", tool_use_id: "c1", content: "body", is_error: false }] },
    ]);
    expect(out).toEqual([
      { role: "system", content: "Be brief." },
      { role: "user", content: "Read a.md" },
      {
        role: "assistant",
        content: "Reading.",
        tool_calls: [
          {
            id: "c1",
            type: "function",
            function: { name: "read_note", arguments: '{"path":"a.md"}' },
            extra_content: { google: { thought_signature: "sig" } },
          },
        ],
      },
      { role: "tool", tool_call_id: "c1", content: "body" },
    ]);
  });

  it("gives Gemini a placeholder signature for tool calls made by another model", () => {
    const history = [
      { role: "assistant" as const, content: [{ type: "tool_use" as const, id: "c1", name: "f", input: {} }] },
    ];
    const [gemini] = toChatMessages("", history, true);
    expect(gemini).toMatchObject({ tool_calls: [{ extra_content: { google: { thought_signature: "skip_thought_signature_validator" } } }] });
    const [other] = toChatMessages("", history);
    expect(other).not.toHaveProperty("tool_calls.0.extra_content");
  });

  it("omits an empty system prompt and marks failed tool results", () => {
    const out = toChatMessages("", [
      { role: "user", content: [{ type: "tool_result", tool_use_id: "c1", content: "boom", is_error: true }] },
    ]);
    expect(out).toEqual([{ role: "tool", tool_call_id: "c1", content: "Error: boom" }]);
  });
});

describe("translateChunks", () => {
  it("streams text as one block and ends the turn", async () => {
    const events = await collect([
      { choices: [{ delta: { content: "Hel" } }] },
      { choices: [{ delta: { content: "lo" }, finish_reason: "stop" }] },
    ]);
    expect(events.map((e) => e.type)).toEqual([
      "content_block_start",
      "content_block_delta",
      "content_block_delta",
      "content_block_stop",
      "message_delta",
      "message_stop",
    ]);
    expect(events[4]).toEqual({ type: "message_delta", delta: { stop_reason: "end_turn" } });
  });

  it("handles Gemini's whole tool calls without index and finish_reason stop", async () => {
    const events = await collect([
      {
        choices: [
          {
            delta: {
              tool_calls: [
                { id: "a", type: "function", function: { name: "read_note", arguments: '{"path":"a.md"}' }, extra_content: { s: 1 } },
                { id: "b", type: "function", function: { name: "read_note", arguments: '{"path":"b.md"}' } },
              ],
            },
          },
        ],
      },
      { choices: [{ delta: {}, finish_reason: "stop" }] },
    ]);
    const starts = events.filter((e) => e.type === "content_block_start");
    expect(starts).toEqual([
      { type: "content_block_start", index: 0, content_block: { type: "tool_use", id: "a", name: "read_note", provider_data: { extra_content: { s: 1 } } } },
      { type: "content_block_start", index: 1, content_block: { type: "tool_use", id: "b", name: "read_note" } },
    ]);
    expect(events.find((e) => e.type === "message_delta")).toEqual({ type: "message_delta", delta: { stop_reason: "tool_use" } });
  });

  it("stitches OpenAI's partial tool calls by index", async () => {
    const events = await collect([
      { choices: [{ delta: { tool_calls: [{ index: 0, id: "x", function: { name: "f", arguments: '{"a"' } }] } }] },
      { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: ":1}" } }] } }] },
      { choices: [{ delta: {}, finish_reason: "tool_calls" }] },
    ]);
    const json = events.flatMap((e) => (e.type === "content_block_delta" && e.delta.type === "input_json_delta" ? [e.delta.partial_json] : []));
    expect(json.join("")).toBe('{"a":1}');
    expect(events.filter((e) => e.type === "content_block_start")).toHaveLength(1);
  });

  it("maps a length stop to max_tokens and a streamed error to an error event", async () => {
    const cut = await collect([{ choices: [{ delta: { content: "x" }, finish_reason: "length" }] }]);
    expect(cut.find((e) => e.type === "message_delta")).toEqual({ type: "message_delta", delta: { stop_reason: "max_tokens" } });
    const failed = await collect([{ error: { status: "UNAVAILABLE", message: "busy" } }]);
    expect(failed).toEqual([{ type: "error", error: { type: "UNAVAILABLE", message: "busy" } }]);
  });
});

describe("reasoningEffort", () => {
  it("folds the upper levels into high", () => {
    expect(["low", "medium", "high", "xhigh", "max"].map((e) => reasoningEffort(e as never))).toEqual(["low", "medium", "high", "high", "high"]);
  });
});
