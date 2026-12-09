import { DropdownComponent, setIcon, TextComponent, ToggleComponent } from "obsidian";

import type { ModelChoice } from "@/core/providers";
import { activeProviderId, choiceKey, parseChoiceKey, providerLabel } from "@/core/providers";
import { applySettingValue, clampChatZoom } from "@/core/settingsModel";
import type { EditableSettingKey } from "@/core/settingsModel";
import type { AgentSettings } from "@/core/types";
import { DENSITIES, EFFORT_LEVELS } from "@/core/types";
import { LANGUAGE_NAMES, LANGUAGE_SETTINGS, setLanguage, t } from "@/i18n";
import type { LanguageSetting } from "@/i18n";

/** What the panel needs from the chat view that hosts it. */
export interface OptionsPanelHost {
  readonly settings: AgentSettings;
  /** Models offered by the model picker: every service's list plus the active one. */
  modelChoices(): ModelChoice[];
  /** Persists settings and re-labels every open chat view. */
  saveSettings(): Promise<void>;
  /** Applies the transcript zoom immediately, before the save lands. */
  applyChatZoom(): void;
  onLanguageChanged(): void;
  openSettingsTab(): void;
  /** Prompt picker entries: "" for the built-in text, then prompt-note paths. */
  promptChoices(): { value: string; label: string }[];
  /** Opens the editor on the prompt in use. */
  editPrompt(): void;
  /** Opens the editor on a new prompt note. */
  createPrompt(): void;
}

const ZOOM_STEP = 0.1;

/**
 * Copilot-style options popover anchored above the composer: every chat
 * setting in one compact list, so nothing needs a trip to Obsidian's settings
 * window. Rebuilt on each open, so it always shows the current values; text
 * fields save on change (blur / Enter) rather than per keystroke.
 */
export class OptionsPanel {
  readonly el: HTMLElement;
  private isOpen = false;

  constructor(
    parent: HTMLElement,
    private readonly host: OptionsPanelHost,
  ) {
    this.el = parent.createDiv({ cls: "claudian-mobile-options" });
    this.el.hide();
  }

  get opened(): boolean {
    return this.isOpen;
  }

  toggle(): void {
    if (this.isOpen) this.close();
    else this.open();
  }

  open(): void {
    this.render();
    this.el.show();
    this.isOpen = true;
  }

  close(): void {
    this.el.hide();
    this.el.empty();
    this.isOpen = false;
  }

  /** Re-renders in place, e.g. after the language changed underneath it. */
  refresh(): void {
    if (this.isOpen) this.render();
  }

  private render(): void {
    const chat = t().chat;
    const s = t().settings;
    const settings = this.host.settings;
    this.el.empty();

    const header = this.el.createDiv({ cls: "claudian-mobile-options-header" });
    header.createSpan({ cls: "claudian-mobile-options-title", text: chat.optionsTitle });
    const close = header.createEl("button", {
      cls: "claudian-mobile-icon-button",
      attr: { "aria-label": t().modal.cancel },
    });
    setIcon(close, "x");
    close.addEventListener("click", () => this.close());

    const list = this.el.createDiv({ cls: "claudian-mobile-options-list" });

    // Model
    const models = this.host.modelChoices();
    const grouped = settings.providers.length > 0;
    this.row(list, s.model, (control) => {
      const dropdown = new DropdownComponent(control);
      for (const choice of models) {
        const label = grouped ? `${providerLabel(settings, choice.providerId)} · ${choice.model}` : choice.model;
        dropdown.addOption(choiceKey(choice), label);
      }
      dropdown
        .setValue(choiceKey({ providerId: activeProviderId(settings), model: settings.model }))
        .onChange(async (value) => {
          const choice = parseChoiceKey(value);
          settings.providerId = choice.providerId;
          settings.model = choice.model;
          await this.host.saveSettings();
        });
    });

    // Reasoning effort
    this.row(list, s.effort, (control) => {
      this.segmented(control, EFFORT_LEVELS, (level) => chat.effortNames[level], settings.effort, (level) =>
        this.update("effort", level),
      );
    });

    // Attach current note
    this.row(list, s.includeActiveNote, (control) => {
      new ToggleComponent(control)
        .setValue(settings.includeActiveNote)
        .onChange((value) => void this.update("includeActiveNote", value));
    });

    // Layout density
    this.row(list, chat.layout, (control) => {
      this.segmented(control, DENSITIES, (density) => chat.densityNames[density], settings.density, (density) =>
        this.update("density", density),
      );
    });

    // Text size (the same factor as pinch-to-zoom on the transcript)
    this.row(list, chat.textSize, (control) => {
      const stepper = control.createDiv({ cls: "claudian-mobile-options-stepper" });
      const smaller = stepper.createEl("button", { attr: { "aria-label": chat.textSizeSmaller } });
      setIcon(smaller, "minus");
      const value = stepper.createSpan({ cls: "claudian-mobile-options-stepper-value" });
      const larger = stepper.createEl("button", { attr: { "aria-label": chat.textSizeLarger } });
      setIcon(larger, "plus");
      const show = () => value.setText(`${Math.round(settings.chatZoom * 100)}%`);
      const step = (delta: number) => {
        settings.chatZoom = clampChatZoom(Math.round((settings.chatZoom + delta) * 10) / 10);
        this.host.applyChatZoom();
        show();
        void this.host.saveSettings();
      };
      smaller.addEventListener("click", () => step(-ZOOM_STEP));
      larger.addEventListener("click", () => step(ZOOM_STEP));
      show();
    });

    // Output and tool-loop limits
    this.row(list, s.maxOutputTokens, (control) => this.numberInput(control, "maxOutputTokens"));
    this.row(list, s.maxIterations, (control) => this.numberInput(control, "maxIterations"));

    // Endpoint and key
    this.row(list, s.baseUrl, (control) => {
      // Obsidian components are thenable (`.then(cb)`), so don't return one.
      this.textInput(control, "baseUrl", settings.baseUrl);
    });
    this.row(list, s.apiKey, (control) => {
      const text = this.textInput(control, "apiKey", settings.apiKey);
      text.inputEl.type = "password";
    });

    // System prompt: pick one, then edit it (or start a new one) in a full editor
    const prompt = list.createDiv({ cls: "claudian-mobile-options-row is-stacked" });
    prompt.createDiv({ cls: "claudian-mobile-options-label", text: s.systemPrompt });
    const promptControl = prompt.createDiv({ cls: "claudian-mobile-options-control claudian-mobile-options-prompt" });
    const picker = new DropdownComponent(promptControl);
    for (const choice of this.host.promptChoices()) picker.addOption(choice.value, choice.label);
    picker.setValue(settings.systemPromptSource).onChange((value) => void this.update("systemPromptSource", value));
    const edit = promptControl.createEl("button", { text: t().prompt.edit });
    edit.addEventListener("click", () => {
      this.close();
      this.host.editPrompt();
    });
    const create = promptControl.createEl("button", { text: t().prompt.create });
    create.addEventListener("click", () => {
      this.close();
      this.host.createPrompt();
    });

    // Vault instructions file (e.g. AGENTS.md), appended to the prompt
    this.row(list, s.instructionsFile, (control) => {
      const text = this.textInput(control, "instructionsFile", settings.instructionsFile);
      text.setPlaceholder("AGENTS.md");
    });

    // Interface language
    this.row(list, s.language, (control) => {
      const dropdown = new DropdownComponent(control);
      for (const value of LANGUAGE_SETTINGS) {
        dropdown.addOption(value, value === "auto" ? s.languageAuto : LANGUAGE_NAMES[value]);
      }
      dropdown.setValue(settings.language).onChange(async (value) => {
        settings.language = value as LanguageSetting;
        setLanguage(settings.language);
        await this.host.saveSettings();
        this.host.onLanguageChanged();
      });
    });

    // Everything else (integrations, fetching / testing models) stays in the settings tab.
    const more = this.el.createEl("button", { cls: "claudian-mobile-options-more", text: chat.moreSettings });
    more.addEventListener("click", () => {
      this.close();
      this.host.openSettingsTab();
    });
  }

  private row(list: HTMLElement, label: string, build: (control: HTMLElement) => void): void {
    const row = list.createDiv({ cls: "claudian-mobile-options-row" });
    row.createDiv({ cls: "claudian-mobile-options-label", text: label });
    build(row.createDiv({ cls: "claudian-mobile-options-control" }));
  }

  /** A row of mutually exclusive buttons; cheaper on a phone than a dropdown. */
  private segmented<T extends string>(
    control: HTMLElement,
    values: readonly T[],
    label: (value: T) => string,
    current: T,
    pick: (value: T) => Promise<unknown>,
  ): void {
    const group = control.createDiv({ cls: "claudian-mobile-options-segmented" });
    const buttons = values.map((value) => {
      const button = group.createEl("button", { text: label(value) });
      button.toggleClass("is-active", value === current);
      button.addEventListener("click", () => {
        for (const other of buttons) other.toggleClass("is-active", other === button);
        void pick(value);
      });
      return button;
    });
  }

  private numberInput(control: HTMLElement, key: "maxOutputTokens" | "maxIterations"): void {
    const text = new TextComponent(control);
    text.inputEl.type = "number";
    text.inputEl.min = key === "maxOutputTokens" ? "0" : "1";
    text.inputEl.inputMode = "numeric";
    text.setValue(String(this.host.settings[key]));
    text.inputEl.addEventListener("change", () => {
      // An unusable value is dropped and the field shows the saved one again.
      void this.update(key, text.getValue()).then((ok) => {
        if (!ok) text.setValue(String(this.host.settings[key]));
      });
    });
  }

  private textInput(control: HTMLElement, key: EditableSettingKey, value: string): TextComponent {
    const text = new TextComponent(control);
    text.setValue(value);
    text.inputEl.addEventListener("change", () => {
      void this.update(key, text.getValue()).then(() => text.setValue(String(this.host.settings[key])));
    });
    return text;
  }

  private async update(key: EditableSettingKey, value: unknown): Promise<boolean> {
    if (!applySettingValue(this.host.settings, key, value)) return false;
    await this.host.saveSettings();
    return true;
  }
}
