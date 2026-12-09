import type { Plugin } from "obsidian";

import type { AgentSettings, ConversationMessage } from "@/core/types";

/** Which history note the active conversation is saved to. */
export interface CurrentConversation {
  id: string;
  /** Null until the first save creates the note. */
  path: string | null;
  /** ISO timestamp. */
  created: string;
}

export interface PersistedData {
  settings: AgentSettings;
  conversation: ConversationMessage[];
  current?: CurrentConversation | null;
}

/**
 * Persists the single active conversation via Obsidian's plugin data store
 * (saveData/loadData), which survives the app process being killed while
 * backgrounded — important on Android, where in-memory state alone is not
 * enough to keep a conversation across app switches.
 */
export class ConversationStore {
  private messages: ConversationMessage[] = [];
  private current: CurrentConversation | null = null;

  constructor(
    private readonly plugin: Plugin,
    private readonly getSettings: () => AgentSettings,
  ) {}

  async load(): Promise<ConversationMessage[]> {
    const raw = (await this.plugin.loadData()) as Partial<PersistedData> | null;
    this.messages = raw?.conversation ?? [];
    const current = raw?.current;
    this.current =
      current && typeof current.id === "string" && typeof current.created === "string"
        ? { id: current.id, path: typeof current.path === "string" ? current.path : null, created: current.created }
        : null;
    return this.messages;
  }

  async save(messages: ConversationMessage[]): Promise<void> {
    this.messages = messages;
    await this.persist();
  }

  async clear(): Promise<void> {
    this.messages = [];
    this.current = null;
    await this.persist();
  }

  getCurrent(): CurrentConversation | null {
    return this.current;
  }

  /** Swaps in another conversation (e.g. one reopened from history) and persists it. */
  async replace(messages: ConversationMessage[], current: CurrentConversation | null): Promise<void> {
    this.messages = messages;
    this.current = current;
    await this.persist();
  }

  async setCurrent(current: CurrentConversation | null): Promise<void> {
    this.current = current;
    await this.persist();
  }

  getMessages(): ConversationMessage[] {
    return this.messages;
  }

  /** Re-persists the current messages together with the latest settings snapshot. */
  async persistCurrent(): Promise<void> {
    await this.persist();
  }

  private async persist(): Promise<void> {
    const data: PersistedData = {
      settings: this.getSettings(),
      conversation: this.messages,
      current: this.current,
    };
    await this.plugin.saveData(data);
  }
}
