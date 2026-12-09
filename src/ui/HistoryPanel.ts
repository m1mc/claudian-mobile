import { setIcon } from "obsidian";

import { t } from "@/i18n";
import type { ConversationSummary } from "@/store/ConversationHistory";

export interface HistoryPanelHost {
  list(): Promise<ConversationSummary[]>;
  /** Path of the active conversation's note, highlighted in the list. */
  currentPath(): string | null;
  open(path: string): Promise<void>;
  /** Asks for confirmation; resolves true when the note was deleted. */
  remove(summary: ConversationSummary): Promise<boolean>;
  onClosed(): void;
}

/** Popover listing saved conversations, newest first; tap to reopen, trash to delete. */
export class HistoryPanel {
  readonly el: HTMLElement;
  private isOpen = false;

  constructor(
    parent: HTMLElement,
    private readonly host: HistoryPanelHost,
  ) {
    this.el = parent.createDiv({ cls: "claudian-mobile-options claudian-mobile-history" });
    this.el.hide();
  }

  get opened(): boolean {
    return this.isOpen;
  }

  async open(): Promise<void> {
    this.isOpen = true;
    this.el.show();
    await this.render();
  }

  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.el.hide();
    this.el.empty();
    this.host.onClosed();
  }

  private async render(): Promise<void> {
    const strings = t().history;
    this.el.empty();
    const header = this.el.createDiv({ cls: "claudian-mobile-options-header" });
    header.createSpan({ cls: "claudian-mobile-options-title", text: strings.title });
    const close = header.createEl("button", {
      cls: "claudian-mobile-icon-button clickable-icon",
      attr: { "aria-label": t().modal.cancel },
    });
    setIcon(close, "x");
    close.addEventListener("click", () => this.close());

    const list = this.el.createDiv({ cls: "claudian-mobile-options-list" });
    const items = await this.host.list();
    if (!this.isOpen) return;
    if (items.length === 0) {
      list.createDiv({ cls: "claudian-mobile-history-empty", text: strings.empty });
      return;
    }

    const current = this.host.currentPath();
    for (const item of items) {
      const row = list.createDiv({ cls: "claudian-mobile-history-item" });
      row.toggleClass("is-current", item.path === current);
      const text = row.createDiv({ cls: "claudian-mobile-history-text" });
      const title = item.title || strings.untitled;
      text.createDiv({ cls: "claudian-mobile-history-title", text: title });
      text.createDiv({ cls: "claudian-mobile-history-date", text: formatUpdated(item.updated) });
      text.addEventListener("click", () => {
        this.close();
        void this.host.open(item.path);
      });

      const remove = row.createEl("button", {
        cls: "claudian-mobile-icon-button clickable-icon",
        attr: { "aria-label": strings.deleteAria },
      });
      setIcon(remove, "trash-2");
      remove.addEventListener("click", () => {
        void this.host.remove(item).then((deleted) => {
          if (deleted && this.isOpen) void this.render();
        });
      });
    }
  }
}

/** "2026-12-08T16:30:12.000Z" -> local "2026-12-08 16:30". */
function formatUpdated(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
