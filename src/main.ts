import { Platform, Plugin, TFile, WorkspaceLeaf } from "obsidian";

import type { AgentSettings, RegisteredTool } from "@/core/types";
import { findProvider, normalizeProviders } from "@/core/providers";
import { clampChatZoom } from "@/core/settingsModel";
import {
  composeSystemPrompt,
  DEFAULT_CONVERSATION_FOLDER,
  DEFAULT_PROMPT_FOLDER,
  normalizeFolder,
  stripFrontmatter,
} from "@/core/systemPrompt";
import { DENSITIES, EFFORT_LEVELS, OPEN_LOCATIONS } from "@/core/types";
import { FeishuService } from "@/feishu/FeishuService";
import { setLanguage, t } from "@/i18n";
import { ConversationHistory } from "@/store/ConversationHistory";
import { ConversationStore } from "@/store/ConversationStore";
import { createToolRegistry } from "@/tools";
import { ChatView, VIEW_TYPE_CHAT } from "@/ui/ChatView";
import { ClaudianMobileSettingsTab, DEFAULT_SETTINGS } from "@/ui/SettingsTab";

export default class ClaudianMobilePlugin extends Plugin {
  settings: AgentSettings = DEFAULT_SETTINGS;
  tools!: Map<string, RegisteredTool>;
  conversationStore!: ConversationStore;
  history!: ConversationHistory;
  feishu!: FeishuService;
  private ribbonIconEl: HTMLElement | null = null;

  async onload(): Promise<void> {
    await this.loadSettings();

    this.feishu = new FeishuService(
      () => this.settings.feishu,
      async (auth) => {
        this.settings.feishu = auth;
        await this.saveSettings();
      },
    );
    this.tools = createToolRegistry(
      this.app.vault,
      this.feishu,
      () => ({
        apiKey: this.settings.tikhubApiKey,
        baseUrl: this.settings.tikhubBaseUrl,
      }),
      () => ({
        dashscopeApiKey: this.settings.dashscopeApiKey,
        siliconflowApiKey: this.settings.siliconflowApiKey,
      }),
    );
    this.conversationStore = new ConversationStore(this, () => this.settings);
    this.history = new ConversationHistory(
      this.app.vault,
      () => this.settings.conversationFolder,
      // Honors the user's "deleted files" preference (system trash, .trash, or delete).
      (file) => this.app.fileManager.trashFile(file),
    );

    this.registerView(VIEW_TYPE_CHAT, (leaf: WorkspaceLeaf) => new ChatView(leaf, this));

    this.ribbonIconEl = this.addRibbonIcon("bot", t().ribbon.openChat, () => void this.activateView());
    // Obsidian reads the command name once, at registration time, so this
    // one only picks up a language change on the next plugin load.
    this.addCommand({
      // Obsidian namespaces command ids by plugin id on its own.
      id: "open-chat",
      name: t().commands.openChat,
      callback: () => void this.activateView(),
    });

    this.addSettingTab(new ClaudianMobileSettingsTab(this.app, this));
  }

  /**
   * Called by the settings tab after the Language setting changes: re-label
   * everything that is already on screen. The desktop ribbon tooltip reads
   * straight off aria-label, so it re-labels here; mobile keeps its own copy
   * of the title and only catches up on the next plugin load.
   */
  onLanguageChanged(): void {
    this.ribbonIconEl?.setAttr("aria-label", t().ribbon.openChat);
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_CHAT)) {
      if (leaf.view instanceof ChatView) void leaf.view.refreshLanguage();
    }
  }

  /** Re-labels the composer's model/effort chips wherever the chat is open. */
  private refreshChatViews(): void {
    for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_CHAT)) {
      if (leaf.view instanceof ChatView) leaf.view.refreshComposerState();
    }
  }

  /**
   * Opens this plugin's tab in Obsidian's settings window, for the entries
   * the chat view's options panel does not carry (integrations, model tests).
   * `app.setting` is not part of the public API, so a missing method just
   * falls back to opening the settings window on its own.
   */
  openSettingsTab(): void {
    const setting = (this.app as unknown as { setting?: { open?(): void; openTabById?(id: string): void } }).setting;
    setting?.open?.();
    setting?.openTabById?.(this.manifest.id);
  }

  /** Prompt notes in the prompt folder, sorted by name. */
  listPromptNotes(): TFile[] {
    const prefix = `${this.settings.promptFolder}/`;
    return this.app.vault
      .getMarkdownFiles()
      .filter((file) => file.path.startsWith(prefix))
      .sort((a, b) => a.basename.localeCompare(b.basename));
  }

  /**
   * The system prompt for the next request: the chosen prompt note (or the
   * built-in text when none is chosen or the note is gone), plus the vault
   * instructions file when one is set and exists.
   */
  async resolveSystemPrompt(): Promise<string> {
    const { vault } = this.app;
    let base = this.settings.systemPrompt;
    const source = this.settings.systemPromptSource ? vault.getAbstractFileByPath(this.settings.systemPromptSource) : null;
    if (source instanceof TFile) base = stripFrontmatter(await vault.cachedRead(source));

    const path = this.settings.instructionsFile;
    const file = path ? vault.getAbstractFileByPath(path) : null;
    const instructions = file instanceof TFile ? { path: file.path, content: await vault.cachedRead(file) } : null;
    return composeSystemPrompt(base, instructions);
  }

  onunload(): void {
    // Views are torn down by Obsidian; ChatView.onClose() aborts any in-flight request.
  }

  private chatOpensInMainArea(): boolean {
    const location = this.settings.openLocation;
    return location === "main" || (location === "auto" && Platform.isPhone);
  }

  private async activateView(): Promise<void> {
    const { workspace } = this.app;
    const inMainArea = this.chatOpensInMainArea();
    const existing = workspace.getLeavesOfType(VIEW_TYPE_CHAT)[0];
    // A chat restored from the saved layout (which iPhone and iPad share) may
    // sit where this device should not show it; reopen it in the right place.
    // The conversation lives in the data store, so nothing is lost.
    if (existing && (existing.getRoot() === workspace.rightSplit) === !inMainArea) {
      await workspace.revealLeaf(existing);
      return;
    }
    existing?.detach();
    const leaf = inMainArea
      ? workspace.getLeaf("tab")
      : (workspace.getRightLeaf(false) ?? workspace.getLeaf("tab"));
    await leaf.setViewState({ type: VIEW_TYPE_CHAT, active: true });
    await workspace.revealLeaf(leaf);
  }

  private async loadSettings(): Promise<void> {
    const raw = (await this.loadData()) as { settings?: Partial<AgentSettings> } | null;
    this.settings = { ...DEFAULT_SETTINGS, ...raw?.settings };
    // Data written by an older version has no model list, or an effort of
    // "default" (a level that no longer exists); a hand-edited data.json can
    // have the wrong shape for either. Both fall back to the defaults.
    if (!Array.isArray(this.settings.modelOptions)) {
      this.settings.modelOptions = [...DEFAULT_SETTINGS.modelOptions];
    }
    this.settings.providers = normalizeProviders(this.settings.providers);
    if (typeof this.settings.providerId !== "string" || !findProvider(this.settings, this.settings.providerId)) {
      this.settings.providerId = "";
    }
    if (!EFFORT_LEVELS.includes(this.settings.effort)) {
      this.settings.effort = DEFAULT_SETTINGS.effort;
    }
    this.settings.chatZoom = clampChatZoom(this.settings.chatZoom);
    // 4096 was the default before 0.5.2 and, with thinking counted against
    // it, cut replies off; data.json stores the default, so switch it once
    // to the automatic limit.
    if (this.settings.maxOutputTokens === 4096 && raw?.settings?.openLocation === undefined) {
      this.settings.maxOutputTokens = DEFAULT_SETTINGS.maxOutputTokens;
    }
    // Both fields are new in this version, so older data.json lacks them.
    if (typeof this.settings.includeActiveNote !== "boolean") {
      this.settings.includeActiveNote = DEFAULT_SETTINGS.includeActiveNote;
    }
    if (!DENSITIES.includes(this.settings.density)) {
      this.settings.density = DEFAULT_SETTINGS.density;
    }
    if (!OPEN_LOCATIONS.includes(this.settings.openLocation)) {
      this.settings.openLocation = DEFAULT_SETTINGS.openLocation;
    }
    for (const key of ["systemPromptSource", "instructionsFile"] as const) {
      if (typeof this.settings[key] !== "string") this.settings[key] = "";
    }
    this.settings.promptFolder = normalizeFolder(String(this.settings.promptFolder ?? ""), DEFAULT_PROMPT_FOLDER);
    this.settings.conversationFolder = normalizeFolder(
      String(this.settings.conversationFolder ?? ""),
      DEFAULT_CONVERSATION_FOLDER,
    );
    // A hand-edited data.json can hold a malformed feishu block; treat it
    // as disconnected rather than letting bad shapes reach the OAuth layer.
    const feishu = this.settings.feishu;
    if (feishu && (typeof feishu.clientId !== "string" || typeof feishu.refreshToken !== "string")) {
      this.settings.feishu = null;
    }
    setLanguage(this.settings.language);
  }

  /**
   * data.json changed on disk, e.g. synced from another device: use its
   * settings now instead of overwriting them with this device's copy on the
   * next save.
   */
  async onExternalSettingsChange(): Promise<void> {
    await this.loadSettings();
    this.refreshChatViews();
  }

  async saveSettings(): Promise<void> {
    await this.conversationStore.persistCurrent();
    this.refreshChatViews();
  }
}
