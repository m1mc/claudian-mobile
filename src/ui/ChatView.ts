import { ItemView, Menu, Notice, Platform, Scope, setIcon, TFile, WorkspaceLeaf } from "obsidian";

import { runAgentLoop } from "@/core/AgentLoop";
import { conversationTitle, localTimestamp, newConversationId, sanitizeFileName } from "@/core/conversationFormat";
import {
  buildNoteContextBlock,
  isNoteContextCandidate,
  isResumeBlock,
  noteDisplayName,
  parseNoteContext,
} from "@/core/noteContext";
import { frontmatterOf, stripFrontmatter } from "@/core/systemPrompt";
import type { ModelChoice } from "@/core/providers";
import { activeConnection, activeProviderId, choiceLabel, modelChoices } from "@/core/providers";
import { clampChatZoom } from "@/core/settingsModel";
import type { ContentBlock, ConversationMessage } from "@/core/types";
import { EFFORT_LEVELS } from "@/core/types";
import { t } from "@/i18n";
import type ClaudianMobilePlugin from "@/main";
import type { ConversationSummary } from "@/store/ConversationHistory";
import { ensureFolder, uniqueNotePath } from "@/store/vaultFolders";

import { confirmAction } from "./ConfirmModal";
import { HistoryPanel } from "./HistoryPanel";
import { OptionsPanel } from "./OptionsPanel";
import { PromptEditorModal } from "./PromptEditorModal";
import { DEFAULT_SYSTEM_PROMPT } from "./SettingsTab";
import { StreamRenderer } from "./StreamRenderer";

export const VIEW_TYPE_CHAT = "claudian-mobile-chat";

/**
 * Sidebar chat view: message list + composer, driving AgentLoop and
 * persisting the single active conversation through the plugin's
 * ConversationStore. Deliberately single-conversation (no multi-tab session
 * manager) to keep the mobile v1 minimal.
 */
export class ChatView extends ItemView {
  private messages: ConversationMessage[] = [];
  private streamRenderer!: StreamRenderer;
  private messagesEl!: HTMLElement;
  private welcomeEl: HTMLElement | null = null;
  private inputEl!: HTMLTextAreaElement;
  private sendScope!: Scope;
  private newButton!: HTMLButtonElement;
  private modelButton!: HTMLButtonElement;
  private modelLabelEl!: HTMLElement;
  private effortButton!: HTMLButtonElement;
  private effortLabelEl!: HTMLElement;
  private optionsButton!: HTMLButtonElement;
  private optionsPanel!: OptionsPanel;
  private historyButton!: HTMLButtonElement;
  private historyPanel!: HistoryPanel;
  private contextRowEl!: HTMLElement;
  private sendButton!: HTMLButtonElement;
  private stopButton!: HTMLButtonElement;
  /**
   * A one-message override of the "attach current note" default for one
   * note: the chip's × sets attach=false, the faint chip sets attach=true.
   * Cleared after each send, and ignored once another note is active.
   */
  private noteOverride: { path: string; attach: boolean } | null = null;
  private isStreaming = false;
  private abortController: AbortController | null = null;
  /** Distance between the two fingers when the current pinch began; 0 = not pinching. */
  private pinchStartDistance = 0;
  private pinchStartZoom = 1;

  constructor(
    leaf: WorkspaceLeaf,
    private readonly plugin: ClaudianMobilePlugin,
  ) {
    super(leaf);
  }

  getViewType(): string {
    return VIEW_TYPE_CHAT;
  }

  getDisplayText(): string {
    return "Claudian Mobile";
  }

  getIcon(): string {
    return "bot";
  }

  async onOpen(): Promise<void> {
    const root = this.contentEl;
    root.empty();
    root.addClass("claudian-mobile-view");

    this.messagesEl = root.createDiv({ cls: "claudian-mobile-messages" });
    this.streamRenderer = new StreamRenderer(this.app, this.messagesEl, this);
    this.applyChatZoom();
    this.registerPinchZoom();

    // Claudian-style composer: a single bordered card holding the borderless
    // textarea and, below it, one toolbar row of quiet controls. Desktop
    // Claudian splits these across a nav row and a toolbar; on a phone the
    // vertical space matters more, so everything folds into one row.
    const composer = root.createDiv({ cls: "claudian-mobile-composer" });
    const plugin = this.plugin;
    this.optionsPanel = new OptionsPanel(composer, {
      // A getter, so the panel never holds on to a replaced settings object.
      get settings() {
        return plugin.settings;
      },
      saveSettings: () => this.plugin.saveSettings(),
      applyChatZoom: () => this.applyChatZoom(),
      openSettingsTab: () => this.plugin.openSettingsTab(),
      promptChoices: () => this.promptChoices(),
      editPrompt: () => void this.editPrompt(),
      createPrompt: () => this.createPrompt(),
    });
    this.historyPanel = new HistoryPanel(composer, {
      list: () => this.plugin.history.list(),
      currentPath: () => this.plugin.conversationStore.getCurrent()?.path ?? null,
      open: (path) => this.openFromHistory(path),
      remove: (summary) => this.removeFromHistory(summary),
      onClosed: () => this.historyButton.removeClass("is-active"),
    });
    const wrapper = composer.createDiv({ cls: "claudian-mobile-input-wrapper mod-raised" });
    // Copilot-style context row: the note that will ride along with the next message.
    this.contextRowEl = wrapper.createDiv({ cls: "claudian-mobile-context-row" });
    this.inputEl = wrapper.createEl("textarea", {
      cls: "claudian-mobile-input",
      attr: { rows: "1" },
    });
    this.inputEl.addEventListener("input", () => this.autoResize());
    // The resting height differs from the focused one (see composer.css).
    // Obsidian's keymap sees Mod+Enter first (and on iPadOS Cmd+Enter never
    // reaches the textarea), so the shortcut goes through a scope that is
    // active only while the composer has focus.
    this.sendScope = new Scope(this.app.scope);
    this.sendScope.register(["Mod"], "Enter", () => {
      void this.handleSend();
      return false;
    });
    this.inputEl.addEventListener("focus", () => {
      this.app.keymap.pushScope(this.sendScope);
      this.autoResize();
    });
    this.inputEl.addEventListener("blur", () => {
      this.app.keymap.popScope(this.sendScope);
      this.autoResize();
    });
    this.inputEl.addEventListener("keydown", (evt) => {
      if (evt.key !== "Enter" || evt.defaultPrevented) return;
      // Ctrl/Cmd+Enter also sends on phones and tablets, where a plain Enter
      // inserts a newline. Only a plain Enter defers to an input method.
      if (evt.ctrlKey || evt.metaKey || (!evt.shiftKey && !evt.isComposing && !Platform.isMobile)) {
        evt.preventDefault();
        void this.handleSend();
      }
    });

    const toolbar = wrapper.createDiv({ cls: "claudian-mobile-input-toolbar" });
    // square-pen, not plus: a "+" here reads as "attach", which this is not.
    this.newButton = toolbar.createEl("button", { cls: "claudian-mobile-icon-button clickable-icon" });
    setIcon(this.newButton, "square-pen");
    this.newButton.addEventListener("click", () => void this.handleNewConversation());
    this.historyButton = toolbar.createEl("button", { cls: "claudian-mobile-icon-button clickable-icon" });
    setIcon(this.historyButton, "history");
    this.historyButton.addEventListener("click", () => {
      if (this.historyPanel.opened) {
        this.historyPanel.close();
        return;
      }
      this.closeOptions();
      this.historyButton.addClass("is-active");
      void this.historyPanel.open();
    });
    this.modelButton = toolbar.createEl("button", { cls: "claudian-mobile-chip-button clickable-icon" });
    this.modelLabelEl = this.modelButton.createSpan({ cls: "claudian-mobile-chip-label" });
    setIcon(this.modelButton.createSpan({ cls: "claudian-mobile-chip-chevron" }), "chevron-down");
    this.modelButton.addEventListener("click", (evt) => this.openModelMenu(evt));
    this.effortButton = toolbar.createEl("button", { cls: "claudian-mobile-chip-button clickable-icon" });
    this.effortLabelEl = this.effortButton.createSpan({ cls: "claudian-mobile-chip-label" });
    setIcon(this.effortButton.createSpan({ cls: "claudian-mobile-chip-chevron" }), "chevron-down");
    this.effortButton.addEventListener("click", (evt) => this.openEffortMenu(evt));
    this.optionsButton = toolbar.createEl("button", { cls: "claudian-mobile-icon-button clickable-icon" });
    setIcon(this.optionsButton, "sliders-horizontal");
    this.optionsButton.addEventListener("click", () => {
      this.historyPanel.close();
      this.optionsPanel.toggle();
      this.optionsButton.toggleClass("is-active", this.optionsPanel.opened);
    });
    this.sendButton = toolbar.createEl("button", { cls: "claudian-mobile-send-button clickable-icon" });
    setIcon(this.sendButton, "arrow-up");
    this.sendButton.addEventListener("click", () => void this.handleSend());
    this.stopButton = toolbar.createEl("button", { cls: "claudian-mobile-stop-button clickable-icon" });
    setIcon(this.stopButton, "square");
    this.stopButton.hide();
    this.stopButton.addEventListener("click", () => this.abortController?.abort());
    this.applyLanguage();
    this.registerOptionsDismissal();

    // The chip follows whichever note was last active, so track every switch.
    this.registerEvent(this.app.workspace.on("file-open", () => this.renderContextRow()));
    this.registerEvent(this.app.workspace.on("active-leaf-change", () => this.renderContextRow()));
    this.registerEvent(this.app.vault.on("rename", () => this.renderContextRow()));
    this.registerEvent(this.app.vault.on("delete", () => this.renderContextRow()));

    this.messages = await this.plugin.conversationStore.load();
    await this.renderHistory();
    this.updateWelcome();
  }

  async onClose(): Promise<void> {
    this.app.keymap.popScope(this.sendScope);
    this.abortController?.abort();
  }

  /** Writes the current locale into the composer chrome. */
  private applyLanguage(): void {
    const strings = t().chat;
    this.inputEl.setAttr("placeholder", strings.placeholder);
    this.newButton.setAttr("aria-label", strings.newButtonAria);
    this.historyButton.setAttr("aria-label", strings.historyButtonAria);
    this.optionsButton.setAttr("aria-label", strings.optionsButtonAria);
    this.sendButton.setAttr("aria-label", strings.sendButtonAria);
    this.stopButton.setAttr("aria-label", strings.stopButtonAria);
    this.refreshComposerState();
  }

  /**
   * Keeps the claude.ai-style serif greeting in the transcript while the
   * conversation is empty, and drops it as soon as the first message lands.
   */
  private updateWelcome(): void {
    const empty = this.messages.length === 0;
    if (empty && !this.welcomeEl) {
      this.welcomeEl = this.messagesEl.createDiv({ cls: "claudian-mobile-welcome" });
      this.welcomeEl.createDiv({ cls: "claudian-mobile-welcome-text", text: t().chat.welcome });
    } else if (!empty && this.welcomeEl) {
      this.welcomeEl.remove();
      this.welcomeEl = null;
    }
  }

  /**
   * Re-labels the model and effort chips from the current settings. Called
   * after either chip is used, and by the plugin after the settings tab
   * changes the same values, so the two never drift apart.
   */
  refreshComposerState(): void {
    // The settings tab can save before onOpen() has built the composer.
    if (!this.modelButton) return;
    const strings = t().chat;
    const model = this.plugin.settings.model;
    // setText() on the button itself would wipe out the leading icon span.
    this.modelLabelEl.setText(model ? shortModelLabel(model) : strings.modelUnset);
    this.modelButton.setAttr("aria-label", strings.modelButtonAria(model || strings.modelUnset));

    const effortName = strings.effortNames[this.plugin.settings.effort];
    this.effortLabelEl.setText(effortName);
    this.effortButton.setAttr("aria-label", strings.effortButtonAria(effortName));

    this.contentEl.toggleClass("is-compact", this.plugin.settings.density === "compact");
    this.applyChatZoom();
    this.renderContextRow();
  }

  /** The active note, when it is a text file read_note can return. */
  private activeNote(): TFile | null {
    const file = this.app.workspace.getActiveFile();
    return file && isNoteContextCandidate(file.extension) ? file : null;
  }

  /** Path of the note the next message will carry, or null when none goes along. */
  private attachedNotePath(): string | null {
    const file = this.activeNote();
    if (!file) return null;
    const override = this.noteOverride?.path === file.path ? this.noteOverride : null;
    const attach = override ? override.attach : this.plugin.settings.includeActiveNote;
    return attach ? file.path : null;
  }

  /**
   * Draws the context row: a solid chip with × when the active note will be
   * sent, a faint "+" chip to send it anyway when it won't, nothing when no
   * text note is open.
   */
  private renderContextRow(): void {
    if (!this.contextRowEl) return;
    this.contextRowEl.empty();
    const file = this.activeNote();
    this.contextRowEl.toggle(file !== null);
    if (!file) return;

    const strings = t().chat;
    const attached = this.attachedNotePath() !== null;
    const chip = this.contextRowEl.createDiv({
      cls: `claudian-mobile-note-chip${attached ? "" : " is-off"}`,
      attr: { "aria-label": attached ? strings.noteChipAria(file.path) : `${strings.noteChipAdd}: ${file.path}` },
    });
    setIcon(chip.createSpan({ cls: "claudian-mobile-note-chip-icon" }), attached ? "file-text" : "plus");
    chip.createSpan({ cls: "claudian-mobile-note-chip-name", text: noteDisplayName(file.path) });

    if (attached) {
      const remove = chip.createEl("button", {
        cls: "claudian-mobile-note-chip-remove clickable-icon",
        attr: { "aria-label": strings.noteChipRemoveAria },
      });
      setIcon(remove, "x");
      remove.addEventListener("click", (evt) => {
        evt.stopPropagation();
        this.noteOverride = { path: file.path, attach: false };
        this.renderContextRow();
      });
    } else {
      chip.addEventListener("click", () => {
        this.noteOverride = { path: file.path, attach: true };
        this.renderContextRow();
      });
    }
  }

  private closeOptions(): void {
    this.optionsPanel.close();
    this.optionsButton.removeClass("is-active");
  }

  /** Closes the options or history popover on Escape or a tap anywhere outside it. */
  private registerOptionsDismissal(): void {
    const inside = (target: Node, panel: HTMLElement, button: HTMLElement) => panel.contains(target) || button.contains(target);
    this.registerDomEvent(document, "pointerdown", (evt: PointerEvent) => {
      const target = evt.target as Node | null;
      if (!target) return;
      // Dropdown option lists and confirm dialogs render outside the panels; leave those alone.
      if (target.instanceOf(Element) && target.closest(".menu, .suggestion-container, .modal-container")) return;
      if (this.optionsPanel.opened && !inside(target, this.optionsPanel.el, this.optionsButton)) this.closeOptions();
      if (this.historyPanel.opened && !inside(target, this.historyPanel.el, this.historyButton)) this.historyPanel.close();
    });
    this.registerDomEvent(this.contentEl, "keydown", (evt: KeyboardEvent) => {
      if (evt.key !== "Escape") return;
      this.closeOptions();
      this.historyPanel.close();
    });
  }

  /** Prompt picker entries: the built-in text, then every note in the prompt folder. */
  private promptChoices(): { value: string; label: string }[] {
    const choices = [{ value: "", label: t().prompt.builtIn }];
    for (const file of this.plugin.listPromptNotes()) choices.push({ value: file.path, label: file.basename });
    const source = this.plugin.settings.systemPromptSource;
    // A chosen note outside the folder (or since moved) still shows, by path.
    if (source && !choices.some((c) => c.value === source)) choices.push({ value: source, label: source });
    return choices;
  }

  /** Opens the editor on the prompt in use: its note, or the built-in text. */
  private async editPrompt(): Promise<void> {
    const settings = this.plugin.settings;
    const { vault } = this.app;
    const file = settings.systemPromptSource ? vault.getAbstractFileByPath(settings.systemPromptSource) : null;
    if (file instanceof TFile) {
      const original = await vault.read(file);
      new PromptEditorModal(this.app, {
        title: t().prompt.editorTitle(file.basename),
        content: stripFrontmatter(original),
        onSave: async (content) => {
          // Keep the note's frontmatter (e.g. one copied from another plugin) as it was.
          await vault.modify(file, `${frontmatterOf(original)}${content.trim()}\n`);
        },
      }).open();
      return;
    }
    new PromptEditorModal(this.app, {
      title: t().prompt.editorTitle(t().prompt.builtIn),
      content: settings.systemPrompt,
      defaultContent: DEFAULT_SYSTEM_PROMPT,
      onSave: async (content) => {
        settings.systemPrompt = content;
        await this.plugin.saveSettings();
      },
    }).open();
  }

  /** Opens the editor on a new prompt note, seeded with the built-in text, and selects it on save. */
  private createPrompt(): void {
    const settings = this.plugin.settings;
    const { vault } = this.app;
    new PromptEditorModal(this.app, {
      title: t().prompt.newTitle,
      name: "",
      content: settings.systemPrompt,
      onSave: async (content, name) => {
        const folder = settings.promptFolder;
        await ensureFolder(vault, folder);
        const path = uniqueNotePath(vault, folder, sanitizeFileName(name) || "Prompt");
        await vault.create(path, `${content.trim()}\n`);
        settings.systemPromptSource = path;
        await this.plugin.saveSettings();
      },
    }).open();
  }

  /**
   * Writes the active conversation to its history note, creating the note on
   * the first save. A failure is reported but never interrupts the chat.
   */
  private async saveToHistory(): Promise<void> {
    if (this.messages.length === 0) return;
    const store = this.plugin.conversationStore;
    const current = store.getCurrent() ?? { id: newConversationId(), path: null, created: localTimestamp() };
    try {
      const path = await this.plugin.history.save(
        {
          id: current.id,
          title: conversationTitle(this.messages),
          created: current.created,
          updated: localTimestamp(),
          model: this.plugin.settings.model,
          messages: this.messages,
        },
        current.path,
      );
      await store.setCurrent({ ...current, path });
    } catch (err) {
      new Notice(t().history.saveFailed(err instanceof Error ? err.message : String(err)));
    }
  }

  private async openFromHistory(path: string): Promise<void> {
    if (this.isStreaming) return;
    const record = await this.plugin.history.load(path);
    if (!record) {
      new Notice(t().history.loadFailed);
      return;
    }
    this.messages = record.messages;
    await this.plugin.conversationStore.replace(record.messages, { id: record.id, path, created: record.created });
    await this.rerenderTranscript();
  }

  private async removeFromHistory(summary: ConversationSummary): Promise<boolean> {
    const strings = t().history;
    const confirmed = await confirmAction(this.app, {
      title: strings.confirmDeleteTitle,
      message: strings.confirmDeleteMessage(summary.title || strings.untitled),
      confirmText: strings.confirmDeleteAction,
    });
    if (!confirmed) return false;
    await this.plugin.history.remove(summary.path);
    // Deleting the open conversation leaves an empty one in its place.
    if (summary.path === this.plugin.conversationStore.getCurrent()?.path && !this.isStreaming) {
      await this.startEmptyConversation();
    }
    return true;
  }

  private async rerenderTranscript(): Promise<void> {
    this.messagesEl.empty();
    this.welcomeEl = null;
    await this.renderHistory();
    this.updateWelcome();
  }

  /** Models offered by the chip: every service's list, plus whatever is active. */
  private modelChoices(): ModelChoice[] {
    return modelChoices(this.plugin.settings);
  }

  private openModelMenu(evt: MouseEvent): void {
    const settings = this.plugin.settings;
    const menu = new Menu();
    const choices = this.modelChoices();
    // One "Model" heading; services are only separated, not named, to save space.
    menu.addItem((item) => item.setTitle(t().chat.modelMenuTitle).setIsLabel(true));
    const active = activeProviderId(settings);
    let group: string | null = null;
    for (const choice of choices) {
      if (group !== null && choice.providerId !== group) menu.addSeparator();
      group = choice.providerId;
      menu.addItem((item) =>
        item
          .setTitle(choiceLabel(settings, choices, choice))
          .setChecked(choice.providerId === active && choice.model === settings.model)
          .onClick(() => void this.applySettingChange(() => {
            settings.providerId = choice.providerId;
            settings.model = choice.model;
          })),
      );
    }
    menu.showAtMouseEvent(evt);
  }

  private openEffortMenu(evt: MouseEvent): void {
    const strings = t().chat;
    const menu = new Menu();
    menu.addItem((item) => item.setTitle(strings.effortMenuTitle).setIsLabel(true));
    for (const level of EFFORT_LEVELS) {
      menu.addItem((item) =>
        item
          .setTitle(strings.effortNames[level])
          .setChecked(level === this.plugin.settings.effort)
          .onClick(() => void this.applySettingChange(() => {
            this.plugin.settings.effort = level;
          })),
      );
    }
    menu.showAtMouseEvent(evt);
  }

  /**
   * Applies a chip's pick to the shared settings. saveSettings() persists it
   * and re-labels the chips in every open chat view, this one included.
   */
  private async applySettingChange(mutate: () => void): Promise<void> {
    mutate();
    await this.plugin.saveSettings();
  }

  /**
   * Re-labels the view after the Language setting changes. Already-rendered
   * tool-call blocks carry localized status text too, so the transcript is
   * rebuilt as well — except mid-stream, where the live turn owns the DOM.
   */
  async refreshLanguage(): Promise<void> {
    this.applyLanguage();
    this.optionsPanel.refresh();
    if (this.isStreaming) return;
    this.messagesEl.empty();
    this.welcomeEl = null;
    await this.renderHistory();
    this.updateWelcome();
  }

  /**
   * Two-finger pinch on the transcript scales the message text, since
   * Obsidian mobile disables the WebView's native pinch zoom outright.
   * CSS `zoom` (unlike transform: scale) reflows the text to the new size.
   */
  private registerPinchZoom(): void {
    const distance = (touches: TouchList) =>
      Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);

    this.registerDomEvent(
      this.messagesEl,
      "touchstart",
      (evt: TouchEvent) => {
        if (evt.touches.length !== 2) return;
        this.pinchStartDistance = distance(evt.touches);
        this.pinchStartZoom = this.plugin.settings.chatZoom;
      },
      { passive: true },
    );

    this.registerDomEvent(
      this.messagesEl,
      "touchmove",
      (evt: TouchEvent) => {
        if (evt.touches.length !== 2 || this.pinchStartDistance === 0) return;
        // Without this the browser treats the two fingers as a scroll.
        evt.preventDefault();
        this.plugin.settings.chatZoom = clampChatZoom(
          this.pinchStartZoom * (distance(evt.touches) / this.pinchStartDistance),
        );
        this.applyChatZoom();
      },
      { passive: false },
    );

    const endPinch = (evt: TouchEvent) => {
      if (this.pinchStartDistance === 0 || evt.touches.length >= 2) return;
      this.pinchStartDistance = 0;
      void this.plugin.saveSettings();
    };
    this.registerDomEvent(this.messagesEl, "touchend", endPinch);
    this.registerDomEvent(this.messagesEl, "touchcancel", endPinch);
  }

  applyChatZoom(): void {
    const zoom = this.plugin.settings.chatZoom;
    this.messagesEl.style.setProperty("zoom", zoom === 1 ? "" : String(zoom));
  }

  private autoResize(): void {
    this.inputEl.setCssStyles({ height: "auto" });
    // Half of what is visible: on iOS the keyboard shrinks the visual viewport, not
    // innerHeight. The CSS max-height (50vh) is the fallback without visualViewport.
    const visible = window.visualViewport?.height ?? window.innerHeight;
    const cap = Math.round(visible * 0.5);
    this.inputEl.setCssStyles({ height: `${Math.min(this.inputEl.scrollHeight, cap)}px` });
  }

  private async renderHistory(): Promise<void> {
    for (let i = 0; i < this.messages.length; i++) {
      const msg = this.messages[i];

      if (msg.role === "user") {
        // A note-context block rides in front of the text it was sent with.
        let notePath: string | null = null;
        for (const block of msg.content) {
          if (block.type !== "text" || isResumeBlock(block.text)) continue;
          const path = parseNoteContext(block.text);
          if (path !== null) {
            notePath = path;
            continue;
          }
          this.streamRenderer.renderUserMessage(block.text, notePath);
          notePath = null;
        }
        continue;
      }

      const handle = this.streamRenderer.beginAssistantTurn();
      for (const block of msg.content) {
        if (block.type === "text") {
          handle.appendText(block.text);
        } else if (block.type === "tool_use") {
          handle.startToolCall(block.id, block.name);
          handle.setToolCallInput(block.id, block.input);
        }
      }

      const next = this.messages[i + 1];
      if (next?.role === "user") {
        for (const block of next.content) {
          if (block.type === "tool_result") {
            handle.completeToolCall(block.tool_use_id, { content: block.content, isError: block.is_error });
          }
        }
      }
      await handle.finalize();
    }
  }

  private setStreaming(streaming: boolean): void {
    this.isStreaming = streaming;
    this.sendButton.toggle(!streaming);
    this.stopButton.toggle(streaming);
    this.newButton.disabled = streaming;
    this.historyButton.disabled = streaming;
    // The in-flight request already carries the old model/effort; block the
    // chips so a mid-stream switch can't look like it applied to this turn.
    this.modelButton.disabled = streaming;
    this.effortButton.disabled = streaming;
    this.inputEl.disabled = streaming;
  }

  /**
   * Starts a fresh conversation. The current one is already in its history
   * note (saved after every turn), so nothing is lost and no confirmation is
   * needed. Blocked mid-stream so an in-flight turn can't write its "done"
   * messages back over the new state.
   */
  private async handleNewConversation(): Promise<void> {
    if (this.isStreaming) return;
    await this.saveToHistory();
    await this.startEmptyConversation();
    this.inputEl.value = "";
    this.autoResize();
    this.inputEl.focus();
  }

  private async startEmptyConversation(): Promise<void> {
    this.messages = [];
    await this.plugin.conversationStore.clear();
    await this.rerenderTranscript();
  }

  private async handleSend(): Promise<void> {
    if (this.isStreaming) return;
    const text = this.inputEl.value.trim();
    if (!text) return;
    if (!activeConnection(this.plugin.settings).apiKey) {
      new Notice(t().chat.missingApiKey);
      return;
    }

    this.inputEl.value = "";
    this.autoResize();
    this.optionsPanel.close();
    this.optionsButton.removeClass("is-active");

    const notePath = this.attachedNotePath();
    const blocks: ContentBlock[] = notePath ? [buildNoteContextBlock(notePath), { type: "text", text }] : [{ type: "text", text }];
    this.noteOverride = null;
    this.renderContextRow();

    // If the previous turn never got an assistant reply (e.g. it errored
    // out before completing), the last message is still role "user".
    // Appending a second consecutive user message would violate the API's
    // strict user/assistant alternation on the next request, so fold the
    // new text into that same trailing message instead of starting a new one.
    const lastMessage = this.messages[this.messages.length - 1];
    if (lastMessage?.role === "user") {
      lastMessage.content.push(...blocks);
    } else {
      this.messages.push({ role: "user", content: blocks });
    }
    this.updateWelcome();
    this.streamRenderer.renderUserMessage(text, notePath);
    await this.plugin.conversationStore.save(this.messages);

    this.setStreaming(true);
    this.abortController = new AbortController();
    const handle = this.streamRenderer.beginAssistantTurn();

    try {
      // The prompt note and instructions file are re-read per send, so edits apply at once.
      const settings = { ...this.plugin.settings, systemPrompt: await this.plugin.resolveSystemPrompt() };
      for await (const event of runAgentLoop(this.messages, this.plugin.tools, settings, this.abortController.signal)) {
        switch (event.type) {
          case "text_delta":
            handle.appendText(event.text);
            break;
          case "tool_use_start":
            handle.startToolCall(event.id, event.name);
            break;
          case "tool_use_input":
            handle.setToolCallInput(event.id, event.input);
            break;
          case "tool_result":
            handle.completeToolCall(event.id, event.result);
            break;
          case "done":
            this.messages = event.messages;
            await this.plugin.conversationStore.save(this.messages);
            break;
          case "error":
            this.streamRenderer.renderError(event.message);
            break;
          case "notice":
            this.streamRenderer.renderNotice(event.message);
            break;
          default:
            break;
        }
      }
    } finally {
      await handle.finalize();
      this.setStreaming(false);
      this.abortController = null;
      await this.saveToHistory();
    }
  }
}

/** "claude-haiku-4-5-20251001" -> "haiku-4-5": enough to tell the chips apart. */
export function shortModelLabel(model: string): string {
  return model.replace(/^claude-/, "").replace(/-\d{8}$/, "");
}
