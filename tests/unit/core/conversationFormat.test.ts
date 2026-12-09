import {
  conversationFileName,
  conversationTitle,
  localTimestamp,
  parseConversation,
  sanitizeFileName,
  serializeConversation,
} from "@/core/conversationFormat";
import type { ConversationRecord } from "@/core/conversationFormat";
import { buildNoteContextBlock, buildResumeBlock } from "@/core/noteContext";
import type { ConversationMessage } from "@/core/types";

const messages: ConversationMessage[] = [
  { role: "user", content: [buildNoteContextBlock("Notes/A.md"), { type: "text", text: "Summarize: 100% done?\nsecond line" }] },
  {
    role: "assistant",
    content: [
      { type: "text", text: "Reading it." },
      { type: "tool_use", id: "t1", name: "read_note", input: { path: "Notes/A.md" } },
    ],
  },
  { role: "user", content: [{ type: "tool_result", tool_use_id: "t1", content: "body with %% and ```" }] },
  { role: "assistant", content: [{ type: "text", text: "It is about **A**." }] },
];

function record(): ConversationRecord {
  return {
    id: "abc-123",
    title: conversationTitle(messages),
    created: "2026-12-08T16:30:05",
    updated: "2026-12-08T16:31:00",
    model: "qwen4-35b-a3b",
    messages,
  };
}

describe("conversation notes", () => {
  it("round-trips the exact message list, including % and fences in tool output", () => {
    const parsed = parseConversation(serializeConversation(record()));
    expect(parsed).toEqual(record());
  });

  it("keeps the raw JSON on one line inside an Obsidian comment, with no literal %", () => {
    const text = serializeConversation(record());
    const line = text.split("\n").find((l) => l.startsWith("claudian-messages: "))!;
    expect(line.slice("claudian-messages: ".length)).not.toContain("%");
    expect(text).toMatch(/\n%%\nclaudian-messages: .*\n%%\n$/);
  });

  it("writes a readable transcript without the note tag or tool results", () => {
    // Only the readable part; the raw JSON after "%%" holds the tag verbatim.
    const text = serializeConversation(record()).split("\n%%\n")[0];
    expect(text).toContain("### You\n\nCurrent note: `Notes/A.md`\n\nSummarize: 100% done?");
    expect(text).toContain("- `read_note` {\"path\":\"Notes/A.md\"}");
    expect(text).not.toContain("<current_note");
    expect(text.split("### You").length - 1).toBe(1);
  });

  it("ignores notes that are not saved conversations", () => {
    expect(parseConversation("# Just a note")).toBeNull();
    expect(parseConversation("---\nclaudian-conversation: x\n---\nno messages")).toBeNull();
  });

  it("quotes titles that YAML would misread", () => {
    const text = serializeConversation({ ...record(), title: 'a: "b"' });
    expect(text).toContain('title: "a: \\"b\\""');
    expect(parseConversation(text)?.title).toBe('a: "b"');
  });
});

describe("resume messages", () => {
  it("leaves hidden resume messages out of the transcript and title", () => {
    const withResume: ConversationMessage[] = [
      { role: "user", content: [{ type: "text", text: "Question" }] },
      { role: "assistant", content: [{ type: "text", text: "Part one" }] },
      { role: "user", content: [buildResumeBlock()] },
      { role: "assistant", content: [{ type: "text", text: "part two" }] },
    ];
    const text = serializeConversation({ ...record(), messages: withResume }).split("\n%%\n")[0];
    expect(text.split("### You").length - 1).toBe(1);
    expect(text).not.toContain("connection_resumed");
    expect(conversationTitle([withResume[2], withResume[0]])).toBe("Question");
  });
});

describe("titles and file names", () => {
  it("takes the first line of the first question, skipping the note tag", () => {
    expect(conversationTitle(messages)).toBe("Summarize: 100% done?");
    expect(conversationTitle([])).toBe("");
  });

  it("shortens long titles", () => {
    const long = "x".repeat(80);
    expect(conversationTitle([{ role: "user", content: [{ type: "text", text: long }] }])).toHaveLength(48);
  });

  it("builds a dated file name without characters vault names cannot hold", () => {
    expect(conversationFileName(record())).toBe("2026-12-08 1630 Summarize 100% done.md");
    expect(conversationFileName({ ...record(), title: "" })).toBe("2026-12-08 1630 abc-123.md");
    expect(sanitizeFileName('..a/b\\c:d*e?f"g<h>i|j#k^l[m]')).toBe("a b c d e f g h i j k l m");
  });

  it("formats local time without a zone", () => {
    expect(localTimestamp(new Date(2026, 11, 8, 9, 5, 7))).toBe("2026-12-08T09:05:07");
  });
});
