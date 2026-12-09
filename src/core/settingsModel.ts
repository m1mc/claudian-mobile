import { DEFAULT_BASE_URL } from "./AnthropicClient";
import { DEFAULT_CONVERSATION_FOLDER, DEFAULT_PROMPT_FOLDER, normalizeFolder } from "./systemPrompt";
import type { AgentSettings, Density, EffortLevel, OpenLocation } from "./types";
import { DENSITIES, EFFORT_LEVELS, OPEN_LOCATIONS } from "./types";

/**
 * Settings that both the settings tab and the chat view's options panel can
 * edit. Language is absent: switching it also re-labels the UI, so each
 * caller handles it itself.
 */
export type EditableSettingKey =
  | "apiKey"
  | "baseUrl"
  | "model"
  | "modelOptions"
  | "effort"
  | "maxOutputTokens"
  | "maxIterations"
  | "systemPrompt"
  | "systemPromptSource"
  | "promptFolder"
  | "instructionsFile"
  | "conversationFolder"
  | "chatZoom"
  | "includeActiveNote"
  | "density"
  | "openLocation";

/**
 * Validates `value` and writes it into `settings`. Returns false, leaving
 * `settings` untouched, when the value is unusable (e.g. a non-positive token
 * limit typed halfway through editing), so callers can skip the save.
 */
export function applySettingValue(settings: AgentSettings, key: EditableSettingKey, value: unknown): boolean {
  switch (key) {
    case "apiKey":
      settings.apiKey = String(value).trim();
      return true;
    case "baseUrl":
      settings.baseUrl = String(value).trim() || DEFAULT_BASE_URL;
      return true;
    case "model":
      settings.model = String(value).trim();
      return true;
    case "modelOptions":
      settings.modelOptions = Array.isArray(value) ? parseModelOptions(value.join("\n")) : parseModelOptions(String(value));
      return true;
    case "effort":
      if (!EFFORT_LEVELS.includes(value as EffortLevel)) return false;
      settings.effort = value as EffortLevel;
      return true;
    case "maxOutputTokens":
    case "maxIterations": {
      const n = Number(value);
      // 0 makes the output limit automatic; the iteration cap must stay positive.
      if (!Number.isFinite(n) || n < (key === "maxOutputTokens" ? 0 : 1)) return false;
      settings[key] = Math.floor(n);
      return true;
    }
    case "systemPrompt":
      settings.systemPrompt = String(value);
      return true;
    case "systemPromptSource":
    case "instructionsFile":
      settings[key] = String(value).trim().replace(/^\/+/, "");
      return true;
    case "promptFolder":
      settings.promptFolder = normalizeFolder(String(value), DEFAULT_PROMPT_FOLDER);
      return true;
    case "conversationFolder":
      settings.conversationFolder = normalizeFolder(String(value), DEFAULT_CONVERSATION_FOLDER);
      return true;
    case "chatZoom":
      settings.chatZoom = clampChatZoom(value);
      return true;
    case "includeActiveNote":
      if (typeof value !== "boolean") return false;
      settings.includeActiveNote = value;
      return true;
    case "density":
      if (!DENSITIES.includes(value as Density)) return false;
      settings.density = value as Density;
      return true;
    case "openLocation":
      if (!OPEN_LOCATIONS.includes(value as OpenLocation)) return false;
      settings.openLocation = value as OpenLocation;
      return true;
  }
}

/** One model id per line; blank lines and duplicates are dropped. */
export function parseModelOptions(raw: string): string[] {
  const seen = new Set<string>();
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (trimmed) seen.add(trimmed);
  }
  return Array.from(seen);
}

export const CHAT_ZOOM_MIN = 0.6;
export const CHAT_ZOOM_MAX = 2.5;

/**
 * Clamps a persisted or in-gesture zoom factor; anything unusable (missing in
 * old data.json, hand-edited garbage) falls back to 1, and near-1 values snap
 * to exactly 1 so a sloppy pinch can still land back on the default size.
 */
export function clampChatZoom(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 1;
  const clamped = Math.min(CHAT_ZOOM_MAX, Math.max(CHAT_ZOOM_MIN, value));
  return Math.abs(clamped - 1) < 0.05 ? 1 : clamped;
}
