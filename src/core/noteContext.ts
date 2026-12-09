import type { TextBlock } from "./types";

/**
 * File types the current-note chip offers. read_note returns the file as
 * text, so binary attachments (PDFs, images) are left out.
 */
export const NOTE_CONTEXT_EXTENSIONS = ["md", "canvas", "base", "txt"];

const TAG_RE = /^<current_note path="([^"]*)"\s*\/>/;

/**
 * The text block that tells the model which note the user has open. Only the
 * vault path is sent; the model reads the content itself with read_note when
 * the request needs it, which keeps prompts short and stable across turns.
 *
 * The block is stored in the conversation like any user text, so a reloaded
 * transcript sends the same bytes again and can show the same chip.
 */
export function buildNoteContextBlock(path: string): TextBlock {
  return {
    type: "text",
    text:
      `<current_note path="${escapeAttribute(path)}"/>\n` +
      "The user has this note open. Call read_note with this path when the request concerns it.",
  };
}

/** The note path carried by a block from buildNoteContextBlock(), or null for any other text. */
export function parseNoteContext(text: string): string | null {
  const match = TAG_RE.exec(text);
  return match ? unescapeAttribute(match[1]) : null;
}

/** "Folder/My note.md" -> "My note": what the note chips show. */
export function noteDisplayName(path: string): string {
  const name = path.split("/").pop() ?? path;
  return name.replace(/\.md$/i, "");
}

export function isNoteContextCandidate(extension: string): boolean {
  return NOTE_CONTEXT_EXTENSIONS.includes(extension.toLowerCase());
}

function escapeAttribute(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function unescapeAttribute(value: string): string {
  return value.replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

const RESUME_TAG = "<connection_resumed/>";

/**
 * Hidden follow-up sent after a dropped connection so the model picks up
 * where the cut-off reply stopped. It is part of the conversation the model
 * sees but never shown as a user message.
 */
export function buildResumeBlock(): TextBlock {
  return {
    type: "text",
    text:
      `${RESUME_TAG}\nThe connection dropped mid-reply. Continue exactly where your previous message ` +
      "stopped, without repeating or summarizing what you already wrote.",
  };
}

export function isResumeBlock(text: string): boolean {
  return text.startsWith(RESUME_TAG);
}
