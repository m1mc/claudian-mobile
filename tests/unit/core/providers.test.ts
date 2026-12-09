import { activeConnection, choiceKey, choiceLabel, modelChoices, normalizeProviders, parseChoiceKey } from "@/core/providers";
import { retryDelayMs } from "@/core/http";
import { toAnthropicMessages } from "@/core/AnthropicClient";
import type { AgentSettings } from "@/core/types";

function settings(over: Partial<AgentSettings>): AgentSettings {
  const base = { apiKey: "main-key", baseUrl: "http://local:30000", modelOptions: ["qwen"], model: "qwen", providers: [], providerId: "" };
  return { ...base, ...over } as AgentSettings;
}

const gemini = { id: "g", name: "Gemini", format: "openai" as const, baseUrl: "https://g/v1", apiKey: "gk", models: ["flash", "lite"] };

describe("providers", () => {
  it("uses the main service unless the active model belongs to another", () => {
    expect(activeConnection(settings({}))).toEqual({ format: "anthropic", apiKey: "main-key", baseUrl: "http://local:30000", model: "qwen" });
    expect(activeConnection(settings({ providers: [gemini], providerId: "g", model: "flash" }))).toEqual({
      format: "openai",
      apiKey: "gk",
      baseUrl: "https://g/v1",
      model: "flash",
    });
    // A removed service falls back to the main one.
    expect(activeConnection(settings({ providerId: "gone" })).format).toBe("anthropic");
  });

  it("lists every service's models, main first, keeping an unlisted active model", () => {
    const choices = modelChoices(settings({ providers: [gemini], providerId: "g", model: "custom" }));
    expect(choices).toEqual([
      { providerId: "", model: "qwen" },
      { providerId: "g", model: "custom" },
      { providerId: "g", model: "flash" },
      { providerId: "g", model: "lite" },
    ]);
    expect(parseChoiceKey(choiceKey(choices[2]))).toEqual(choices[2]);
    expect(parseChoiceKey("legacy-model")).toEqual({ providerId: "", model: "legacy-model" });
  });

  it("labels a model by name, naming the service only when the name is shared", () => {
    const s = settings({ providers: [{ ...gemini, models: ["flash", "qwen"] }] });
    const choices = modelChoices(s);
    expect(choiceLabel(s, choices, { providerId: "g", model: "flash" })).toBe("flash");
    expect(choiceLabel(s, choices, { providerId: "g", model: "qwen" })).toBe("qwen · Gemini");
    expect(choiceLabel(s, choices, { providerId: "", model: "qwen" })).toBe("qwen · local");
  });

  it("drops malformed provider entries", () => {
    expect(normalizeProviders([null, { name: "no id" }, { id: "x", format: "weird", models: ["m", 3] }])).toEqual([
      { id: "x", name: "x", format: "openai", baseUrl: "", apiKey: "", models: ["m"] },
    ]);
    expect(normalizeProviders("nope")).toEqual([]);
  });
});

describe("retryDelayMs", () => {
  it("honors Retry-After and Gemini's retryDelay, and gives up on long waits", () => {
    expect(retryDelayMs("3", "", 0)).toBe(3000);
    expect(retryDelayMs(null, '"retryDelay": "4s"', 0)).toBe(4000);
    expect(retryDelayMs(null, "Please retry in 33.5s.", 0)).toBeNull();
    expect(retryDelayMs(null, "busy", 1)).toBe(4000);
  });
});

describe("toAnthropicMessages", () => {
  it("strips provider data from tool calls", () => {
    const out = toAnthropicMessages([
      { role: "assistant", content: [{ type: "tool_use", id: "c", name: "f", input: {}, providerData: { extra_content: {} } }] },
    ]);
    expect(out[0].content[0]).toEqual({ type: "tool_use", id: "c", name: "f", input: {} });
  });
});
