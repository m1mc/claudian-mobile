import { DEFAULT_BASE_URL } from "@/core/AnthropicClient";
import { applySettingValue, clampChatZoom, parseModelOptions } from "@/core/settingsModel";
import type { AgentSettings } from "@/core/types";

function settings(): AgentSettings {
  return {
    language: "auto",
    apiKey: "",
    baseUrl: DEFAULT_BASE_URL,
    model: "m",
    modelOptions: ["m"],
    effort: "high",
    maxOutputTokens: 4096,
    maxIterations: 25,
    systemPrompt: "",
    systemPromptSource: "",
    promptFolder: "claudian/system-prompts",
    instructionsFile: "",
    conversationFolder: "claudian/conversations",
    openLocation: "auto",
    chatZoom: 1,
    includeActiveNote: true,
    density: "compact",
    feishu: null,
    tikhubApiKey: "",
    dashscopeApiKey: "",
    siliconflowApiKey: "",
    tikhubBaseUrl: "",
  };
}

describe("applySettingValue", () => {
  it("trims text fields and falls back to the default base URL", () => {
    const s = settings();
    expect(applySettingValue(s, "apiKey", "  sk-local ")).toBe(true);
    expect(s.apiKey).toBe("sk-local");
    expect(applySettingValue(s, "baseUrl", "  ")).toBe(true);
    expect(s.baseUrl).toBe(DEFAULT_BASE_URL);
    expect(applySettingValue(s, "model", " qwen ")).toBe(true);
    expect(s.model).toBe("qwen");
  });

  it("floors positive limits and rejects unusable ones without touching settings", () => {
    const s = settings();
    expect(applySettingValue(s, "maxOutputTokens", "8000.7")).toBe(true);
    expect(s.maxOutputTokens).toBe(8000);
    expect(applySettingValue(s, "maxOutputTokens", "0")).toBe(true);
    expect(s.maxOutputTokens).toBe(0);
    expect(applySettingValue(s, "maxOutputTokens", "-1")).toBe(false);
    expect(applySettingValue(s, "maxIterations", "0")).toBe(false);
    expect(applySettingValue(s, "maxIterations", "abc")).toBe(false);
    expect(s.maxIterations).toBe(25);
  });

  it("accepts only known effort levels and densities", () => {
    const s = settings();
    expect(applySettingValue(s, "effort", "low")).toBe(true);
    expect(s.effort).toBe("low");
    expect(applySettingValue(s, "effort", "default")).toBe(false);
    expect(applySettingValue(s, "density", "comfortable")).toBe(true);
    expect(s.density).toBe("comfortable");
    expect(applySettingValue(s, "density", "tiny")).toBe(false);
    expect(s.density).toBe("comfortable");
  });

  it("takes only booleans for the note toggle", () => {
    const s = settings();
    expect(applySettingValue(s, "includeActiveNote", false)).toBe(true);
    expect(s.includeActiveNote).toBe(false);
    expect(applySettingValue(s, "includeActiveNote", "true")).toBe(false);
    expect(s.includeActiveNote).toBe(false);
  });

  it("parses the model list from text or an array", () => {
    const s = settings();
    applySettingValue(s, "modelOptions", "a\n\n b \na");
    expect(s.modelOptions).toEqual(["a", "b"]);
    applySettingValue(s, "modelOptions", ["x", "x", " y"]);
    expect(s.modelOptions).toEqual(["x", "y"]);
  });

  it("clamps zoom", () => {
    const s = settings();
    applySettingValue(s, "chatZoom", 9);
    expect(s.chatZoom).toBe(2.5);
  });
});

describe("prompt and history settings", () => {
  it("normalizes folders and falls back to the defaults", () => {
    const s = settings();
    applySettingValue(s, "promptFolder", " /My Prompts/ ");
    expect(s.promptFolder).toBe("My Prompts");
    applySettingValue(s, "conversationFolder", "");
    expect(s.conversationFolder).toBe("claudian/conversations");
  });

  it("keeps the instructions file vault-relative and allows clearing it", () => {
    const s = settings();
    applySettingValue(s, "instructionsFile", " /AGENTS.md ");
    expect(s.instructionsFile).toBe("AGENTS.md");
    applySettingValue(s, "instructionsFile", "");
    expect(s.instructionsFile).toBe("");
  });
});

describe("open location", () => {
  it("accepts only the known locations", () => {
    const s = settings();
    expect(applySettingValue(s, "openLocation", "main")).toBe(true);
    expect(s.openLocation).toBe("main");
    expect(applySettingValue(s, "openLocation", "left")).toBe(false);
    expect(s.openLocation).toBe("main");
  });
});

describe("helpers", () => {
  it("parseModelOptions drops blanks and duplicates", () => {
    expect(parseModelOptions(" a \n\na\nb")).toEqual(["a", "b"]);
  });

  it("clampChatZoom snaps near 1 and rejects garbage", () => {
    expect(clampChatZoom(1.03)).toBe(1);
    expect(clampChatZoom(0.1)).toBe(0.6);
    expect(clampChatZoom("2")).toBe(1);
  });
});
