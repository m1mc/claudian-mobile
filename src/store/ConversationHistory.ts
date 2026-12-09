import { TFile } from "obsidian";
import type { Vault } from "obsidian";

import { conversationFileName, parseConversation, parseFrontmatter, serializeConversation, CONVERSATION_KEY } from "@/core/conversationFormat";
import type { ConversationRecord } from "@/core/conversationFormat";

import { ensureFolder, uniqueNotePath } from "./vaultFolders";

export interface ConversationSummary {
  path: string;
  id: string;
  title: string;
  updated: string;
}

/**
 * Saved conversations as Markdown notes in a vault folder: readable and
 * searchable like any note, and carried by whatever syncs the vault. Each note
 * also holds the exact message list, so a conversation can be reopened and
 * continued. Notes without the conversation frontmatter key are ignored.
 */
export class ConversationHistory {
  constructor(
    private readonly vault: Vault,
    private readonly getFolder: () => string,
    private readonly trash: (file: TFile) => Promise<void>,
  ) {}

  /** Newest first. */
  async list(): Promise<ConversationSummary[]> {
    const prefix = `${this.getFolder()}/`;
    const summaries: ConversationSummary[] = [];
    for (const file of this.vault.getMarkdownFiles()) {
      if (!file.path.startsWith(prefix)) continue;
      const meta = parseFrontmatter(await this.vault.cachedRead(file));
      const id = meta[CONVERSATION_KEY];
      if (!id) continue;
      summaries.push({ path: file.path, id, title: meta.title ?? "", updated: meta.updated ?? meta.created ?? "" });
    }
    return summaries.sort((a, b) => b.updated.localeCompare(a.updated));
  }

  async load(path: string): Promise<ConversationRecord | null> {
    const file = this.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) return null;
    return parseConversation(await this.vault.read(file));
  }

  /**
   * Writes the record over `path` when that note still exists, otherwise
   * into a new note in the folder. Returns the note's path.
   */
  async save(record: ConversationRecord, path: string | null): Promise<string> {
    const content = serializeConversation(record);
    const existing = path ? this.vault.getAbstractFileByPath(path) : null;
    if (existing instanceof TFile) {
      await this.vault.modify(existing, content);
      return existing.path;
    }
    const folder = this.getFolder();
    await ensureFolder(this.vault, folder);
    const target = uniqueNotePath(this.vault, folder, conversationFileName(record).replace(/\.md$/, ""));
    const created = await this.vault.create(target, content);
    return created.path;
  }

  async remove(path: string): Promise<void> {
    const file = this.vault.getAbstractFileByPath(path);
    if (file instanceof TFile) await this.trash(file);
  }
}
