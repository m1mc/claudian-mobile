/** Default spot for prompt notes and for saved conversations, relative to the vault root. */
export const DEFAULT_PROMPT_FOLDER = "claudian/system-prompts";
export const DEFAULT_CONVERSATION_FOLDER = "claudian/conversations";

/** The note body without a leading YAML frontmatter block. */
export function stripFrontmatter(text: string): string {
  if (!text.startsWith("---\n")) return text.trim();
  const end = text.indexOf("\n---", 4);
  if (end === -1) return text.trim();
  return text.slice(text.indexOf("\n", end + 1) + 1).trim();
}

/** The frontmatter block (with its closing line and newline), or "" when there is none. */
export function frontmatterOf(text: string): string {
  if (!text.startsWith("---\n")) return "";
  const end = text.indexOf("\n---", 4);
  if (end === -1) return "";
  const lineEnd = text.indexOf("\n", end + 1);
  return lineEnd === -1 ? `${text}\n` : text.slice(0, lineEnd + 1);
}

/**
 * The system prompt actually sent: the chosen prompt, then the vault
 * instructions file (e.g. AGENTS.md) wrapped in a tag naming its path.
 */
export function composeSystemPrompt(base: string, instructions: { path: string; content: string } | null): string {
  const parts = [base.trim()];
  if (instructions && instructions.content.trim()) {
    parts.push(
      `<vault_instructions path="${instructions.path}">\n${instructions.content.trim()}\n</vault_instructions>`,
    );
  }
  return parts.filter(Boolean).join("\n\n");
}

/** Trims a folder setting to a vault-relative path; empty falls back to `fallback`. */
export function normalizeFolder(value: string, fallback: string): string {
  const cleaned = value.trim().replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
  return cleaned || fallback;
}
