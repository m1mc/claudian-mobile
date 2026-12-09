export interface Choice {
  label: string;
  current: boolean;
  pick(): void;
}

/** Space in px between the menu and a button in the options popover. */
const GAP = 4;

/**
 * Single-choice menu for the model and effort chips and the system prompt
 * picker, only as large as its choices and lined up with the button that opened
 * it. Drawn by the plugin because Obsidian's Menu is native on iOS, where the
 * current item cannot be colored like the one in the history list.
 */
export class ChoicePanel {
  readonly el: HTMLElement;
  /** The button the panel was opened from; null while closed. */
  private button: HTMLElement | null = null;

  constructor(private readonly parent: HTMLElement) {
    this.el = parent.createDiv({ cls: "claudian-mobile-options claudian-mobile-choice-panel" });
    this.el.hide();
  }

  get opened(): boolean {
    return this.button !== null;
  }

  /** Whether `target` is in the panel or on the button that opened it. */
  contains(target: Node): boolean {
    return this.el.contains(target) || (this.button?.contains(target) ?? false);
  }

  /** Opens for `button`, or closes when it is already open for that button. */
  toggle(button: HTMLElement, choices: Choice[]): void {
    const wasOpen = this.button === button;
    this.close();
    if (wasOpen) return;

    this.button = button;
    button.addClass("is-active");
    const list = this.el.createDiv({ cls: "claudian-mobile-options-list" });
    for (const choice of choices) {
      const row = list.createDiv({ cls: "claudian-mobile-history-item" });
      row.toggleClass("is-current", choice.current);
      const text = row.createDiv({ cls: "claudian-mobile-history-text" });
      text.createDiv({ cls: "claudian-mobile-history-title", text: choice.label });
      text.addEventListener("click", () => {
        this.close();
        choice.pick();
      });
    }
    this.el.show();

    // Chips sit inside the composer, where the stylesheet's position above it
    // applies. The picker in the options popover is higher up and wide: go right
    // above it, at the end where its chevron is.
    const bounds = this.parent.getBoundingClientRect();
    const anchor = button.getBoundingClientRect();
    const overPanel = anchor.top < bounds.top;
    this.el.toggleClass("is-over-panel", overPanel);
    const wanted = (overPanel ? anchor.right - this.el.offsetWidth : anchor.left) - bounds.left;
    // Shifted as far as needed to stay within the composer.
    const left = Math.max(0, Math.min(wanted, bounds.width - this.el.offsetWidth));
    this.el.setCssStyles({ left: `${left}px` });
    if (overPanel) {
      const room = anchor.top - (this.parent.parentElement?.getBoundingClientRect().top ?? 0) - 2 * GAP;
      this.el.setCssStyles({ bottom: `${bounds.bottom - anchor.top + GAP}px`, maxHeight: `${room}px` });
    }
  }

  close(): void {
    this.button?.removeClass("is-active");
    this.button = null;
    this.el.hide();
    this.el.empty();
    // Back to the stylesheet's position, which the next menu is measured from.
    this.el.setCssStyles({ left: "", bottom: "", maxHeight: "" });
  }
}
