import { composeSystemPrompt, frontmatterOf, normalizeFolder, stripFrontmatter } from "@/core/systemPrompt";

describe("system prompt helpers", () => {
  const note = "---\ncopilot-system-prompt-default: true\n---\n- Answer in Chinese\n";

  it("drops and keeps frontmatter", () => {
    expect(stripFrontmatter(note)).toBe("- Answer in Chinese");
    expect(frontmatterOf(note)).toBe("---\ncopilot-system-prompt-default: true\n---\n");
    expect(stripFrontmatter("plain")).toBe("plain");
    expect(frontmatterOf("plain")).toBe("");
  });

  it("appends the instructions file in a tag naming its path", () => {
    expect(composeSystemPrompt("Base", { path: "AGENTS.md", content: "Rule 1\n" })).toBe(
      'Base\n\n<vault_instructions path="AGENTS.md">\nRule 1\n</vault_instructions>',
    );
    expect(composeSystemPrompt("Base", null)).toBe("Base");
    expect(composeSystemPrompt("Base", { path: "A.md", content: "  " })).toBe("Base");
  });

  it("normalizes folder settings", () => {
    expect(normalizeFolder(" a/b/ ", "x")).toBe("a/b");
    expect(normalizeFolder("\\\\", "x")).toBe("x");
  });
});
