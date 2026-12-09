import { isResumeBlock, parseNoteContext } from "./noteContext";
import type { ConversationMessage } from "./types";

/** One saved conversation: what a history note holds. */
export interface ConversationRecord {
  id: string;
  /** First line of the first question; empty until the user has asked something. */
  title: string;
  /** ISO timestamps. */
  created: string;
  updated: string;
  model: string;
  messages: ConversationMessage[];
}

/** Frontmatter key that marks a note as a saved conversation. */
export const CONVERSATION_KEY = "claudian-conversation";

const MESSAGES_PREFIX = "claudian-messages: ";
const TITLE_MAX = 48;

/** Local wall-clock time as "2026-12-08T16:30:12": sortable, and what file names show. */
export function localTimestamp(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  );
}

export function newConversationId(now: number = Date.now()): string {
  return `${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** First line of the first real question (note-context blocks skipped), shortened. */
export function conversationTitle(messages: ConversationMessage[]): string {
  for (const msg of messages) {
    if (msg.role !== "user") continue;
    for (const block of msg.content) {
      if (block.type !== "text" || parseNoteContext(block.text) !== null || isResumeBlock(block.text)) continue;
      const line = block.text.trim().split("\n")[0].trim();
      if (!line) continue;
      return line.length > TITLE_MAX ? `${line.slice(0, TITLE_MAX - 1)}…` : line;
    }
  }
  return "";
}

/** "2026-12-08 1630 Title.md", with characters vault file names cannot hold dropped. */
export function conversationFileName(record: ConversationRecord): string {
  const stamp = record.created.slice(0, 16).replace("T", " ").replace(":", "");
  const title = sanitizeFileName(record.title) || record.id;
  return `${stamp} ${title}.md`;
}

export function sanitizeFileName(name: string): string {
  return name
    .replace(/[\\/:*?"<>|#^[\]]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "");
}

/**
 * A readable Markdown transcript followed by the exact message list, kept in
 * an Obsidian comment so reading view hides it. The JSON is one line, with
 * "%" escaped so no string inside it can close the comment early.
 */
export function serializeConversation(record: ConversationRecord): string {
  const lines: string[] = [
    "---",
    `${CONVERSATION_KEY}: ${record.id}`,
    `title: ${JSON.stringify(record.title)}`,
    `created: ${record.created}`,
    `updated: ${record.updated}`,
    `model: ${JSON.stringify(record.model)}`,
    "---",
    "",
  ];

  for (const msg of record.messages) {
    if (msg.role === "user") {
      const texts: string[] = [];
      let notePath: string | null = null;
      for (const block of msg.content) {
        if (block.type !== "text" || isResumeBlock(block.text)) continue;
        const path = parseNoteContext(block.text);
        if (path !== null) notePath = path;
        else texts.push(block.text);
      }
      // Tool results also travel as user messages; they have no text to show.
      if (texts.length === 0) continue;
      lines.push("### You", "");
      if (notePath) lines.push(`Current note: \`${notePath}\``, "");
      lines.push(texts.join("\n\n"), "");
    } else {
      const parts: string[] = [];
      for (const block of msg.content) {
        if (block.type === "text" && block.text.trim()) parts.push(block.text.trim());
        else if (block.type === "tool_use") parts.push(`- \`${block.name}\` ${summarizeInput(block.input)}`);
      }
      if (parts.length === 0) continue;
      lines.push("### Claudian", "", parts.join("\n\n"), "");
    }
  }

  const json = JSON.stringify({ version: 1, messages: record.messages }).replace(/%/g, "\\u0025");
  lines.push("%%", `${MESSAGES_PREFIX}${json}`, "%%", "");
  return lines.join("\n");
}

/** Parses a note written by serializeConversation(); null for anything else. */
export function parseConversation(text: string): ConversationRecord | null {
  const meta = parseFrontmatter(text);
  const id = meta[CONVERSATION_KEY];
  if (!id) return null;

  const line = text.split("\n").find((l) => l.startsWith(MESSAGES_PREFIX));
  if (!line) return null;
  let messages: unknown;
  try {
    messages = (JSON.parse(line.slice(MESSAGES_PREFIX.length)) as { messages?: unknown }).messages;
  } catch {
    return null;
  }
  if (!isMessageList(messages)) return null;

  return {
    id,
    title: meta.title ?? "",
    created: meta.created ?? "",
    updated: meta.updated ?? meta.created ?? "",
    model: meta.model ?? "",
    messages,
  };
}

/** The frontmatter fields serializeConversation() writes; values JSON-decoded when quoted. */
export function parseFrontmatter(text: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!text.startsWith("---\n")) return result;
  const end = text.indexOf("\n---", 4);
  if (end === -1) return result;
  for (const raw of text.slice(4, end).split("\n")) {
    const colon = raw.indexOf(":");
    if (colon <= 0) continue;
    const key = raw.slice(0, colon).trim();
    let value = raw.slice(colon + 1).trim();
    if (value.startsWith('"')) {
      try {
        value = String(JSON.parse(value));
      } catch {
        // Keep the raw text of a hand-edited value.
      }
    }
    result[key] = value;
  }
  return result;
}

function summarizeInput(input: unknown): string {
  const text = typeof input === "string" ? input : (JSON.stringify(input ?? "") ?? "");
  return text.length > 120 ? `${text.slice(0, 119)}…` : text;
}

function isMessageList(value: unknown): value is ConversationMessage[] {
  return (
    Array.isArray(value) &&
    value.every(
      (m) =>
        typeof m === "object" &&
        m !== null &&
        ((m as ConversationMessage).role === "user" || (m as ConversationMessage).role === "assistant") &&
        Array.isArray((m as ConversationMessage).content),
    )
  );
}
