import {
  buildNoteContextBlock,
  isNoteContextCandidate,
  noteDisplayName,
  parseNoteContext,
} from "@/core/noteContext";

describe("note context block", () => {
  it("carries only the path, which parses back", () => {
    const block = buildNoteContextBlock("Folder/My note.md");
    expect(block.type).toBe("text");
    expect(block.text.startsWith('<current_note path="Folder/My note.md"/>')).toBe(true);
    expect(parseNoteContext(block.text)).toBe("Folder/My note.md");
  });

  it("round-trips paths with quotes, ampersands and angle brackets", () => {
    const path = 'A & B/"quoted" <x>.md';
    const block = buildNoteContextBlock(path);
    expect(block.text).not.toContain('"quoted"');
    expect(parseNoteContext(block.text)).toBe(path);
  });

  it("is stable, so a resent transcript keeps the same prompt bytes", () => {
    expect(buildNoteContextBlock("a.md").text).toBe(buildNoteContextBlock("a.md").text);
  });

  it("ignores ordinary user text, even when it mentions the tag later on", () => {
    expect(parseNoteContext("hello")).toBeNull();
    expect(parseNoteContext('see <current_note path="a.md"/>')).toBeNull();
  });
});

describe("note chip helpers", () => {
  it("shows markdown notes without their extension", () => {
    expect(noteDisplayName("Folder/Sub/Note.md")).toBe("Note");
    expect(noteDisplayName("Board.canvas")).toBe("Board.canvas");
  });

  it("offers only text files read_note can return", () => {
    expect(isNoteContextCandidate("md")).toBe(true);
    expect(isNoteContextCandidate("MD")).toBe(true);
    expect(isNoteContextCandidate("canvas")).toBe(true);
    expect(isNoteContextCandidate("pdf")).toBe(false);
    expect(isNoteContextCandidate("png")).toBe(false);
  });
});
