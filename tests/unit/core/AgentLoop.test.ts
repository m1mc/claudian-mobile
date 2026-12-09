import { runAgentLoop } from "@/core/AgentLoop";
import { streamMessage } from "@/core/AnthropicClient";
import type { AgentEvent, AgentSettings, RegisteredTool, StreamEvent } from "@/core/types";

jest.mock("@/core/AnthropicClient");
const mockedStreamMessage = streamMessage as jest.MockedFunction<typeof streamMessage>;

async function* eventsOf(events: StreamEvent[]): AsyncGenerator<StreamEvent> {
  for (const event of events) yield event;
}

const settings: AgentSettings = {
  apiKey: "key",
  baseUrl: "https://api.anthropic.com",
  model: "claude-sonnet-5",
  modelOptions: ["claude-sonnet-5"],
  effort: "high",
  maxOutputTokens: 100,
  maxIterations: 5,
  systemPrompt: "system",
};

async function collect(gen: AsyncGenerator<AgentEvent>): Promise<AgentEvent[]> {
  const out: AgentEvent[] = [];
  for await (const event of gen) out.push(event);
  return out;
}

describe("runAgentLoop", () => {
  afterEach(() => {
    jest.resetAllMocks();
  });

  it("executes a requested tool then continues to a final text turn", async () => {
    const execute = jest.fn().mockResolvedValue({ content: "tool ran" });
    const tools = new Map<string, RegisteredTool>([
      ["read_note", { definition: { name: "read_note", description: "d", input_schema: {} }, execute }],
    ]);

    mockedStreamMessage
      .mockImplementationOnce(() =>
        eventsOf([
          {
            type: "content_block_start",
            index: 0,
            content_block: { type: "tool_use", id: "t1", name: "read_note", input: {} },
          },
          {
            type: "content_block_delta",
            index: 0,
            delta: { type: "input_json_delta", partial_json: '{"path":"A.md"}' },
          },
          { type: "content_block_stop", index: 0 },
          { type: "message_delta", delta: { stop_reason: "tool_use" } },
        ]),
      )
      .mockImplementationOnce(() =>
        eventsOf([
          { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
          { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "Done." } },
          { type: "content_block_stop", index: 0 },
          { type: "message_delta", delta: { stop_reason: "end_turn" } },
        ]),
      );

    const events = await collect(
      runAgentLoop(
        [{ role: "user", content: [{ type: "text", text: "hi" }] }],
        tools,
        settings,
        new AbortController().signal,
      ),
    );

    expect(execute).toHaveBeenCalledWith({ path: "A.md" });
    expect(mockedStreamMessage).toHaveBeenCalledTimes(2);

    expect(events).toContainEqual({ type: "tool_use_start", id: "t1", name: "read_note" });
    expect(events).toContainEqual({
      type: "tool_result",
      id: "t1",
      result: { content: "tool ran", isError: undefined },
    });

    const done = events.find((e) => e.type === "done");
    expect(done?.type).toBe("done");
    if (done?.type === "done") {
      // user(initial), assistant(tool_use), user(tool_result), assistant(text)
      expect(done.messages).toHaveLength(4);
      expect(done.messages[3]).toEqual({ role: "assistant", content: [{ type: "text", text: "Done." }] });
    }
  });

  it("ignores unrecognized content block types (e.g. thinking blocks) instead of misparsing them as tool calls", async () => {
    const tools = new Map<string, RegisteredTool>();

    mockedStreamMessage.mockImplementationOnce(() =>
      eventsOf([
        { type: "content_block_start", index: 0, content_block: { type: "thinking", thinking: "" } },
        { type: "content_block_delta", index: 0, delta: { type: "input_json_delta", partial_json: "should be ignored" } },
        { type: "content_block_stop", index: 0 },
        { type: "content_block_start", index: 1, content_block: { type: "text", text: "" } },
        { type: "content_block_delta", index: 1, delta: { type: "text_delta", text: "Hello." } },
        { type: "content_block_stop", index: 1 },
        { type: "message_delta", delta: { stop_reason: "end_turn" } },
      ]),
    );

    const events = await collect(
      runAgentLoop(
        [{ role: "user", content: [{ type: "text", text: "hi" }] }],
        tools,
        settings,
        new AbortController().signal,
      ),
    );

    expect(events.some((e) => e.type === "tool_use_start")).toBe(false);

    const done = events.find((e) => e.type === "done");
    expect(done?.type).toBe("done");
    if (done?.type === "done") {
      // The thinking block must not appear as a bogus tool_use in persisted history.
      expect(done.messages[1]).toEqual({ role: "assistant", content: [{ type: "text", text: "Hello." }] });
    }
  });

  it("stops and reports an error once maxIterations is reached", async () => {
    const tools = new Map<string, RegisteredTool>();
    mockedStreamMessage.mockImplementation(() =>
      eventsOf([
        {
          type: "content_block_start",
          index: 0,
          content_block: { type: "tool_use", id: "loop", name: "unknown_tool", input: {} },
        },
        { type: "content_block_stop", index: 0 },
        { type: "message_delta", delta: { stop_reason: "tool_use" } },
      ]),
    );

    const events = await collect(
      runAgentLoop(
        [{ role: "user", content: [{ type: "text", text: "hi" }] }],
        tools,
        { ...settings, maxIterations: 3 },
        new AbortController().signal,
      ),
    );

    expect(mockedStreamMessage).toHaveBeenCalledTimes(3);
    expect(events.some((e) => e.type === "error" && /maximum/.test(e.message))).toBe(true);
    expect(events.some((e) => e.type === "done")).toBe(true);
  });

  it("keeps the text of a reply cut off at the output limit and drops its half-sent tool call", async () => {
    mockedStreamMessage.mockImplementationOnce(() =>
      eventsOf([
        { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
        { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "Partial" } },
        {
          type: "content_block_start",
          index: 1,
          content_block: { type: "tool_use", id: "t1", name: "read_note", input: {} },
        },
        { type: "content_block_delta", index: 1, delta: { type: "input_json_delta", partial_json: '{"pa' } },
        { type: "message_delta", delta: { stop_reason: "max_tokens" } },
      ]),
    );
    const events = await collect(
      runAgentLoop([{ role: "user", content: [{ type: "text", text: "Q" }] }], new Map(), settings, new AbortController().signal),
    );
    const done = events.find((e) => e.type === "done");
    expect(done?.type === "done" && done.messages.at(-1)).toEqual({ role: "assistant", content: [{ type: "text", text: "Partial" }] });
    expect(events.some((e) => e.type === "error" && e.message.includes("100"))).toBe(true);
  });

  it("keeps earlier steps and streamed text when the connection drops", async () => {
    const execute = jest.fn().mockResolvedValue({ content: "note body" });
    const tools = new Map<string, RegisteredTool>([
      ["read_note", { definition: { name: "read_note", description: "d", input_schema: {} }, execute }],
    ]);
    mockedStreamMessage
      .mockImplementationOnce(() =>
        eventsOf([
          { type: "content_block_start", index: 0, content_block: { type: "tool_use", id: "t1", name: "read_note", input: {} } },
          { type: "content_block_delta", index: 0, delta: { type: "input_json_delta", partial_json: "{}" } },
          { type: "message_delta", delta: { stop_reason: "tool_use" } },
        ]),
      )
      .mockImplementationOnce(async function* () {
        yield { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } } as StreamEvent;
        yield { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "Half" } } as StreamEvent;
        throw new TypeError("Load failed");
      })
      // Both automatic resumes fail too, so the drop is finally reported.
      .mockImplementationOnce(async function* () {
        yield* [];
        throw new TypeError("Load failed");
      })
      .mockImplementationOnce(async function* () {
        yield* [];
        throw new TypeError("Load failed");
      });
    const events = await collect(
      runAgentLoop([{ role: "user", content: [{ type: "text", text: "Q" }] }], tools, settings, new AbortController().signal),
    );
    const done = events.find((e) => e.type === "done");
    expect(done?.type === "done" && done.messages.map((m) => m.role)).toEqual(["user", "assistant", "user", "assistant", "user"]);
    expect(events.filter((e) => e.type === "notice")).toHaveLength(2);
    const error = events.find((e) => e.type === "error");
    expect(error?.type === "error" && error.message).toMatch(/Load failed/);
    expect(error?.type === "error" && error.message.length).toBeGreaterThan("Load failed".length + 10);
  });

  it("reconnects after a dropped connection and continues the cut-off reply", async () => {
    mockedStreamMessage
      .mockImplementationOnce(async function* () {
        yield { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } } as StreamEvent;
        yield { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "First half" } } as StreamEvent;
        throw new TypeError("Load failed");
      })
      .mockImplementationOnce(() =>
        eventsOf([
          { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
          { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: " second half." } },
          { type: "message_delta", delta: { stop_reason: "end_turn" } },
        ]),
      );
    const events = await collect(
      runAgentLoop([{ role: "user", content: [{ type: "text", text: "Q" }] }], new Map(), settings, new AbortController().signal),
    );
    expect(events.some((e) => e.type === "error")).toBe(false);
    expect(events.filter((e) => e.type === "notice")).toHaveLength(1);
    const done = events.find((e) => e.type === "done");
    const messages = done?.type === "done" ? done.messages : [];
    expect(messages.map((m) => m.role)).toEqual(["user", "assistant", "user", "assistant"]);
    const resume = messages[2].content[0];
    expect(resume.type === "text" && resume.text.startsWith("<connection_resumed/>")).toBe(true);
    // The retried request carried the partial reply and the hidden resume message.
    // (the loop keeps one array, so the call's list has since grown by the final reply).
    expect(mockedStreamMessage.mock.calls[1][0].messages.slice(0, 3)).toEqual(messages.slice(0, 3));
  });

  it("does not retry after Stop", async () => {
    const controller = new AbortController();
    mockedStreamMessage.mockImplementationOnce(async function* () {
      yield* [];
      controller.abort();
      throw new TypeError("Load failed");
    });
    const events = await collect(
      runAgentLoop([{ role: "user", content: [{ type: "text", text: "Q" }] }], new Map(), settings, controller.signal),
    );
    expect(mockedStreamMessage).toHaveBeenCalledTimes(1);
    expect(events.some((e) => e.type === "notice" || e.type === "error")).toBe(false);
  });
});
