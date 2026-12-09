import type { AgentSettings, ProviderConfig, ProviderFormat } from "./types";
import { PROVIDER_FORMATS } from "./types";

/** Where one request goes: the active model and the service it belongs to. */
export interface Connection {
  format: ProviderFormat;
  apiKey: string;
  baseUrl: string;
  model: string;
}

/** One entry of the model menu. */
export interface ModelChoice {
  /** "" for the main service. */
  providerId: string;
  model: string;
}

export const GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/openai";

export type ProviderPreset = "gemini" | "openai" | "anthropic";

export const PROVIDER_PRESETS: Record<ProviderPreset, { name: string; format: ProviderFormat; baseUrl: string }> = {
  gemini: { name: "Gemini", format: "openai", baseUrl: GEMINI_BASE_URL },
  openai: { name: "OpenAI", format: "openai", baseUrl: "" },
  anthropic: { name: "Anthropic", format: "anthropic", baseUrl: "" },
};

export function findProvider(settings: AgentSettings, id: string): ProviderConfig | undefined {
  return id ? settings.providers.find((p) => p.id === id) : undefined;
}

/** Id of the active model's service; "" for the main one, or when its service was removed. */
export function activeProviderId(settings: AgentSettings): string {
  return findProvider(settings, settings.providerId)?.id ?? "";
}

/** The active model and its service; a missing service falls back to the main one. */
export function activeConnection(settings: AgentSettings): Connection {
  const provider = findProvider(settings, settings.providerId);
  if (provider) {
    return { format: provider.format, apiKey: provider.apiKey, baseUrl: provider.baseUrl, model: settings.model };
  }
  return { format: "anthropic", apiKey: settings.apiKey, baseUrl: settings.baseUrl, model: settings.model };
}

/** Every model the menu offers, main service first; the active model is always included. */
export function modelChoices(settings: AgentSettings): ModelChoice[] {
  const active = activeProviderId(settings);
  const choices: ModelChoice[] = [];
  const add = (providerId: string, models: string[]) => {
    const list = active === providerId && settings.model && !models.includes(settings.model) ? [settings.model, ...models] : models;
    for (const model of list) choices.push({ providerId, model });
  };
  add("", settings.modelOptions);
  for (const provider of settings.providers) add(provider.id, provider.models);
  return choices;
}

/** Menu heading for a service: its name, or the main endpoint's host. */
export function providerLabel(settings: AgentSettings, providerId: string): string {
  const provider = findProvider(settings, providerId);
  if (provider) return provider.name;
  try {
    return new URL(settings.baseUrl).hostname;
  } catch {
    return settings.baseUrl;
  }
}

/**
 * A choice's label in model lists: the model name alone, to save space; the
 * service is added only when another service offers the same model name.
 */
export function choiceLabel(settings: AgentSettings, choices: ModelChoice[], choice: ModelChoice): string {
  const shared = choices.some((other) => other.model === choice.model && other.providerId !== choice.providerId);
  return shared ? `${choice.model} · ${providerLabel(settings, choice.providerId)}` : choice.model;
}

/** Encodes a choice as one string, for dropdowns. */
export function choiceKey(choice: ModelChoice): string {
  return `${choice.providerId}\n${choice.model}`;
}

export function parseChoiceKey(key: string): ModelChoice {
  const at = key.indexOf("\n");
  return at < 0 ? { providerId: "", model: key } : { providerId: key.slice(0, at), model: key.slice(at + 1) };
}

export function newProviderId(): string {
  return `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/** Drops malformed entries from a hand-edited or older data.json. */
export function normalizeProviders(raw: unknown): ProviderConfig[] {
  if (!Array.isArray(raw)) return [];
  const providers: ProviderConfig[] = [];
  for (const entry of raw as Partial<ProviderConfig>[]) {
    if (!entry || typeof entry.id !== "string" || !entry.id) continue;
    providers.push({
      id: entry.id,
      name: typeof entry.name === "string" && entry.name.trim() ? entry.name.trim() : entry.id,
      format: PROVIDER_FORMATS.includes(entry.format as ProviderFormat) ? (entry.format as ProviderFormat) : "openai",
      baseUrl: typeof entry.baseUrl === "string" ? entry.baseUrl.trim() : "",
      apiKey: typeof entry.apiKey === "string" ? entry.apiKey.trim() : "",
      models: Array.isArray(entry.models) ? entry.models.filter((m): m is string => typeof m === "string" && m.trim() !== "") : [],
    });
  }
  return providers;
}
