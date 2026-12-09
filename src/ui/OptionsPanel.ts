import { setIcon } from "obsidian";

import { applySettingValue, clampChatZoom } from "@/core/settingsModel";
import type { EditableSettingKey } from "@/core/settingsModel";
import type { AgentSettings } from "@/core/types";
import { DENSITIES } from "@/core/types";
import { t } from "@/i18n";

import type { Choice } from "./ChoicePanel";

/** What the panel needs from the chat view that hosts it. */
export interface OptionsPanelHost {
  readonly settings: AgentSettings;
  /** Persists settings and re-labels every open chat view. */
  saveSettings(): Promise<void>;
  /** Applies the transcript zoom immediately, before the save lands. */
  applyChatZoom(): void;
  openSettingsTab(): void;
  /** Prompt picker entries: "" for the built-in text, then prompt-note paths. */
  promptChoices(): { value: string; label: string }[];
  /** Opens the small choice menu for `button`, or closes it when already open there. */
  toggleChoices(button: HTMLElement, choices: Choice[]): void;
  /** Opens the editor on the prompt in use. */
  editPrompt(): void;
  /** Opens the editor on a new prompt note. */
  createPrompt(): void;
}

const ZOOM_STEP = 0.1;

/**
 * Options popover anchored above the composer, for what is worth changing
 * mid-conversation and has no other quick control: the system prompt, the
 * layout and the text size. Model and effort have their own toolbar menus and
 * the note chip toggles the note per message; everything else lives in the
 * settings tab. It stays open across changes (a native menu would close on
 * every tap) and is rebuilt on each open, so it always shows current values.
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
      cls: "claudian-mobile-icon-button clickable-icon",
      attr: { "aria-label": t().modal.cancel },
    });
    setIcon(close, "x");
    close.addEventListener("click", () => this.close());

    const list = this.el.createDiv({ cls: "claudian-mobile-options-list" });

    // System prompt: pick one, then edit it (or start a new one) in a full editor
    const prompt = list.createDiv({ cls: "claudian-mobile-options-row is-stacked" });
    prompt.createDiv({ cls: "claudian-mobile-options-label", text: s.systemPrompt });
    const promptControl = prompt.createDiv({ cls: "claudian-mobile-options-control claudian-mobile-options-prompt" });
    // A button with our own menu rather than a <select>, whose list iOS draws
    // natively, so the current prompt is marked as in the other menus.
    const choices = this.host.promptChoices();
    const picker = promptControl.createEl("button", { cls: "claudian-mobile-options-picker clickable-icon" });
    const pickerLabel = picker.createSpan({ cls: "claudian-mobile-options-picker-label" });
    setIcon(picker.createSpan({ cls: "claudian-mobile-options-picker-chevron" }), "chevrons-up-down");
    pickerLabel.setText(choices.find((choice) => choice.value === settings.systemPromptSource)?.label ?? "");
    picker.addEventListener("click", () =>
      this.host.toggleChoices(
        picker,
        choices.map((choice) => ({
          label: choice.label,
          current: choice.value === settings.systemPromptSource,
          pick: () => void this.update("systemPromptSource", choice.value).then(() => this.refresh()),
        })),
      ),
    );
    const edit = promptControl.createEl("button", { cls: "clickable-icon", text: t().prompt.edit });
    edit.addEventListener("click", () => {
      this.close();
      this.host.editPrompt();
    });
    const create = promptControl.createEl("button", { cls: "clickable-icon", text: t().prompt.create });
    create.addEventListener("click", () => {
      this.close();
      this.host.createPrompt();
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
      const smaller = stepper.createEl("button", { cls: "clickable-icon", attr: { "aria-label": chat.textSizeSmaller } });
      setIcon(smaller, "minus");
      const value = stepper.createSpan({ cls: "claudian-mobile-options-stepper-value" });
      const larger = stepper.createEl("button", { cls: "clickable-icon", attr: { "aria-label": chat.textSizeLarger } });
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

    // Everything else (service, limits, instructions file, language, integrations) is in the settings tab.
    const more = this.el.createEl("button", { cls: "claudian-mobile-options-more clickable-icon", text: chat.moreSettings });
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
      const button = group.createEl("button", { cls: "clickable-icon", text: label(value) });
      button.toggleClass("is-active", value === current);
      button.addEventListener("click", () => {
        for (const other of buttons) other.toggleClass("is-active", other === button);
        void pick(value);
      });
      return button;
    });
  }

  private async update(key: EditableSettingKey, value: unknown): Promise<boolean> {
    if (!applySettingValue(this.host.settings, key, value)) return false;
    await this.host.saveSettings();
    return true;
  }
}
