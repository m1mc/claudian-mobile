import { TFile } from "obsidian";

import type { ConversationRecord } from "@/core/conversationFormat";
import { ConversationHistory } from "@/store/ConversationHistory";
import { createFakeVault } from "../../helpers/fakeVault";

function record(id: string, title: string, updated: string): ConversationRecord {
  return {
    id,
    title,
    created: "2026-12-08T10:00:00",
    updated,
    model: "m",
    messages: [{ role: "user", content: [{ type: "text", text: title }] }],
  };
}

describe("ConversationHistory", () => {
  it("creates a note, rewrites it in place, and lists newest first", async () => {
    const { vault, files } = createFakeVault({ "claudian/conversations/other.md": "# not a conversation" });
    const history = new ConversationHistory(vault, () => "claudian/conversations", jest.fn());

    const first = await history.save(record("a", "First", "2026-12-08T10:01:00"), null);
    expect(first).toBe("claudian/conversations/2026-12-08 1000 First.md");
    expect(await history.save(record("a", "First", "2026-12-08T10:05:00"), first)).toBe(first);
    const second = await history.save(record("b", "First", "2026-12-08T10:03:00"), null);
    expect(second).toBe("claudian/conversations/2026-12-08 1000 First 2.md");

    const list = await history.list();
    expect(list.map((s) => s.id)).toEqual(["a", "b"]);
    expect((await history.load(first))?.updated).toBe("2026-12-08T10:05:00");
    expect(files.size).toBe(3);
  });

  it("recreates a note whose file was removed, and trashes on delete", async () => {
    const { vault } = createFakeVault();
    const trash = jest.fn(async (_file: TFile) => undefined);
    const history = new ConversationHistory(vault, () => "h", trash);
    const path = await history.save(record("a", "Q", "2026-12-08T10:01:00"), "h/gone.md");
    expect(path).toBe("h/2026-12-08 1000 Q.md");
    await history.remove(path);
    expect(trash).toHaveBeenCalledWith(expect.objectContaining({ path }));
  });
});
