import { App, Modal, Notice, TextAreaComponent, TextComponent } from "obsidian";

import { t } from "@/i18n";

export interface PromptEditorOptions {
  title: string;
  content: string;
  /** Shows an editable name field (for a new prompt note) when set. */
  name?: string;
  /** Shows a "Reset to default" button that loads this text. */
  defaultContent?: string;
  /** Saves; throwing keeps the editor open and shows the error. */
  onSave(content: string, name: string): Promise<void>;
}

/** Near-full-screen editor for one system prompt: easier to read and edit on a phone. */
export class PromptEditorModal extends Modal {
  constructor(
    app: App,
    private readonly options: PromptEditorOptions,
  ) {
    super(app);
  }

  onOpen(): void {
    const { options } = this;
    this.modalEl.addClass("claudian-mobile-prompt-modal");
    this.titleEl.setText(options.title);
    const body = this.contentEl.createDiv({ cls: "claudian-mobile-prompt-editor" });

    let name: TextComponent | null = null;
    if (options.name !== undefined) {
      const row = body.createDiv({ cls: "claudian-mobile-prompt-name" });
      row.createSpan({ text: t().prompt.nameLabel });
      name = new TextComponent(row).setValue(options.name);
    }

    const area = new TextAreaComponent(body);
    area.inputEl.addClass("claudian-mobile-prompt-text");
    area.setValue(options.content);

    const buttons = body.createDiv({ cls: "claudian-mobile-confirm-buttons" });
    if (options.defaultContent !== undefined) {
      const reset = buttons.createEl("button", { cls: "claudian-mobile-prompt-reset", text: t().prompt.resetDefault });
      reset.addEventListener("click", () => {
        area.setValue(options.defaultContent ?? "");
      });
    }
    const cancel = buttons.createEl("button", { text: t().modal.cancel });
    cancel.addEventListener("click", () => this.close());
    const save = buttons.createEl("button", { cls: "mod-cta", text: t().prompt.save });
    save.addEventListener("click", () => {
      save.disabled = true;
      options
        .onSave(area.getValue(), name?.getValue().trim() ?? "")
        .then(() => this.close())
        .catch((err: unknown) => {
          new Notice(t().prompt.saveFailed(err instanceof Error ? err.message : String(err)));
          save.disabled = false;
        });
    });
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
