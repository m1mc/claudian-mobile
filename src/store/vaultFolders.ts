import { normalizePath } from "obsidian";
import type { Vault } from "obsidian";

/** Creates `folder` and any missing parents. */
export async function ensureFolder(vault: Vault, folder: string): Promise<void> {
  let current = "";
  for (const part of folder.split("/")) {
    if (!part) continue;
    current = current ? `${current}/${part}` : part;
    if (!vault.getAbstractFileByPath(current)) await vault.createFolder(current);
  }
}

/** `folder/base.md`, or `folder/base 2.md`, `folder/base 3.md`… when taken. */
export function uniqueNotePath(vault: Vault, folder: string, base: string): string {
  for (let n = 1; ; n++) {
    const candidate = normalizePath(`${folder}/${n === 1 ? base : `${base} ${n}`}.md`);
    if (!vault.getAbstractFileByPath(candidate)) return candidate;
  }
}
