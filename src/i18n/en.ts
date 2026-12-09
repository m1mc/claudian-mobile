import type { Strings } from "./types";

export const en: Strings = {
  ribbon: {
    openChat: "Open Claudian Mobile",
  },
  commands: {
    openChat: "Open chat",
  },
  chat: {
    placeholder: "Ask Claudian…",
    welcome: "What can I help with?",
    newButtonAria: "Start a new conversation",
    sendButtonAria: "Send",
    stopButtonAria: "Stop",
    modelMenuTitle: "Model",
    modelButtonAria: (model) => `Model: ${model}`,
    modelUnset: "Model",
    effortMenuTitle: "Reasoning effort",
    effortButtonAria: (effort) => `Reasoning effort: ${effort}`,
    effortNames: {
      low: "Low",
      medium: "Medium",
      high: "High",
      xhigh: "Extra high",
      max: "Max",
    },
    missingApiKey: "Set your API key in Claudian Mobile settings first.",
    historyButtonAria: "Conversation history",
    optionsButtonAria: "Chat options",
    optionsTitle: "Chat options",
    noteChipAria: (path) => `Sent with this message: ${path}`,
    noteChipRemoveAria: "Leave this note out",
    noteChipAdd: "Current note",
    layout: "Layout",
    densityNames: {
      compact: "Compact",
      comfortable: "Comfortable",
    },
    textSize: "Text size",
    textSizeSmaller: "Smaller text",
    textSizeLarger: "Larger text",
    moreSettings: "All settings…",
  },
  modal: {
    cancel: "Cancel",
  },
  history: {
    title: "History",
    empty: "No saved conversations yet.",
    untitled: "Untitled",
    deleteAria: "Delete conversation",
    confirmDeleteTitle: "Delete conversation",
    confirmDeleteMessage: (title) => `Move "${title}" to the trash?`,
    confirmDeleteAction: "Delete",
    loadFailed: "That conversation note could not be read.",
    saveFailed: (detail) => `Could not save the conversation: ${detail}`,
  },
  prompt: {
    builtIn: "Built-in prompt",
    edit: "Edit",
    create: "New",
    editorTitle: (name) => `System prompt: ${name}`,
    newTitle: "New system prompt",
    nameLabel: "Name",
    save: "Save",
    resetDefault: "Reset to default",
    saveFailed: (detail) => `Could not save the prompt: ${detail}`,
  },
  toolCall: {
    running: "running…",
    done: "done",
    failed: "failed",
  },
  agent: {
    unknownApiError: "Unknown API error.",
    maxIterationsReached: (max) => `Stopped after reaching the maximum of ${max} tool-use iterations.`,
    maxTokensReached: (max) =>
      `The reply was cut off at the output limit (${max} tokens, thinking included). ` +
      `Send "continue", or raise the limit or lower the effort in the chat options.`,
    resuming: (attempt, max) => `Connection lost; reconnecting and continuing (${attempt}/${max})…`,
    networkError: (detail) =>
      `The connection was lost (${detail}). iOS drops requests when the screen locks or Obsidian goes to ` +
      `the background; the server may also be unreachable. What arrived so far is kept; send again to continue.`,
  },
  api: {
    error: (status, type, detail) =>
      `API error ${status}${type ? ` (${type})` : ""}${detail ? `: ${detail}` : ""}`,
    noDetail: "no further detail provided",
  },
  settings: {
    language: "Language",
    languageDesc:
      "Language for the Claudian Mobile interface. The ribbon entry and command palette entry pick up " +
      "the change after the plugin is reloaded.",
    languageAuto: "Follow Obsidian",
    apiKey: "API key",
    apiKeyDesc:
      "Stored in plaintext in this plugin's data.json inside the vault's config folder on this device. " +
      "Do not use a key you aren't comfortable having on this device, especially if the vault is synced.",
    baseUrl: "Base URL",
    baseUrlDesc: (defaultUrl) =>
      "The Anthropic-compatible Messages API endpoint to call. Point it at any gateway that implements " +
      "the same /v1/messages streaming API (e.g. Anthropic, DeepSeek, Kimi, GLM, or a proxy). " +
      `Default: ${defaultUrl}`,
    model: "Model",
    modelDesc: "The model id sent to the API above. Third-party endpoints often use their own model names.",
    modelOptions: "Model list",
    modelOptionsDesc:
      "One model id per line. These are the choices offered by the model button above the composer; " +
      "picking one there updates the Model setting.",
    fetchModels: "Fetch model list",
    fetchModelsDesc:
      "Asks the endpoint above for /v1/models (falling back to the domain root when the path has none) " +
      "and merges the returned ids into Model list. " +
      "Nothing is ever removed — an id the endpoint doesn't advertise may still work.",
    fetchModelsButton: "Fetch",
    fetchModelsFetching: "Fetching…",
    fetchModelsResult: (added, total) => `Endpoint returned ${total} model(s); ${added} new added to Model list.`,
    fetchModelsFailed: (detail) => `Could not fetch the model list: ${detail}`,
    testConnection: "Test connection",
    testConnectionDesc:
      "Sends a real streaming \"hi\" to the endpoint with a model you pick — the same code path chat uses. " +
      "Passing proves streaming chat works with that model; it says nothing about the other models.",
    testConnectionButton: "Test",
    testModalTitle: "Test which model?",
    testRunning: (model) => `Testing ${model}…`,
    testSuccess: (model) => `${model} works: the endpoint returned a valid streaming response.`,
    testFailed: (model, detail) => `${model} failed: ${detail}`,
    effort: "Reasoning effort",
    effortDesc:
      "Sent as output_config.effort, which controls how much the model thinks before answering.",
    maxOutputTokens: "Max output tokens (0 = automatic)",
    maxOutputTokensDesc:
      "Upper bound on tokens the model can generate per turn, thinking included. 0 lets the model decide " +
      "when to stop: a 131072-token safety ceiling is sent, lowered automatically if the endpoint refuses it.",
    maxIterations: "Max tool-use iterations",
    maxIterationsDesc: "Safety cap on how many tool-call round-trips a single reply can make.",
    systemPrompt: "System prompt",
    promptFolder: "Prompt folder",
    promptFolderDesc:
      "Vault folder of system prompt notes. Each note is one prompt; its frontmatter is ignored. " +
      "Pick and edit them from the chat options.",
    instructionsFile: "Vault instructions file",
    instructionsFileDesc:
      "A vault file (e.g. AGENTS.md) appended to every system prompt. Leave empty to send none. " +
      "Long files make every request longer.",
    conversationFolder: "History folder",
    conversationFolderDesc:
      "Conversations are saved here as notes after each reply and can be reopened from the history button.",
    includeActiveNote: "Attach current note",
    includeActiveNoteDesc:
      "Send the vault path of the open note (not its content) with each message; the model reads it with " +
      "read_note when needed. The note chip above the input leaves it out of a single message.",
    density: "Layout",
    densityDesc: "Spacing of the chat view. Compact fits more on a phone screen.",
    openLocation: "Open in",
    openLocationDesc:
      "Where the chat opens. The right sidebar by default (as Copilot does); automatic uses a full-screen " +
      "main-area tab on phones and the right sidebar on tablets and desktop. Applies the next time the chat is opened.",
    openLocationNames: { auto: "Automatic", sidebar: "Right sidebar", main: "Main area tab" },
    feishu: "Feishu",
    feishuDescConnected: (name) => (name ? `Connected as ${name}. ` : "Connected. ") + "Chat can search and read your Feishu cloud documents.",
    feishuDescDisconnected:
      "Connect your Feishu account so chat can search and read your Feishu cloud documents. " +
      "A personal Feishu app is created automatically on first connect; you will confirm twice in the browser. " +
      "Credentials and tokens are stored in plaintext in this plugin's data.json, like the API key above.",
    feishuConnectButton: "Connect",
    feishuDisconnectButton: "Disconnect",
    feishuStageRegistering: "Opened the Feishu app-creation page in your browser — confirm there, then come back.",
    feishuStageAuthorizing: "Opened the Feishu authorization page in your browser — approve there, then come back.",
    feishuConnected: (name) => (name ? `Feishu connected as ${name}.` : "Feishu connected."),
    feishuConnectFailed: (detail) => `Feishu connection failed: ${detail}`,
    feishuDisconnected: "Feishu disconnected.",
    tikhubApiKey: "TikHub API key",
    tikhubApiKeyDesc:
      "Lets chat fetch Douyin video details and search Xiaohongshu notes through TikHub (tikhub.io). " +
      "Requests are pay-per-use on your TikHub account; create a token at user.tikhub.io. " +
      "Stored in plaintext in this plugin's data.json, like the API key above.",
    revealKey: "Show key",
    providers: "Other services",
    providersDesc: (count) =>
      `${count === 0 ? "None yet." : `${count} configured.`} Services beyond the one above (e.g. Gemini). Their models appear in the same model menu, grouped by service.`,
    providersManage: "Manage",
    providersModalTitle: "Other services",
    providersEmpty: "No other services yet. Add one below.",
    providerName: "Name",
    providerFormat: "Format",
    providerFormatNames: { anthropic: "Anthropic Messages", openai: "OpenAI Chat Completions" },
    providerBaseUrl: "Base URL",
    providerBaseUrlDesc: "For OpenAI-compatible services, the URL that ends before /chat/completions.",
    providerApiKey: "API key",
    providerModels: "Models",
    providerModelsDesc: "One model id per line; these appear in the model menu.",
    providerDelete: "Delete",
    providerAdd: "Add service",
    providerAddDesc: "Start from a preset; every field stays editable.",
    providerPresetNames: { gemini: "Gemini (Google AI Studio)", openai: "OpenAI-compatible", anthropic: "Anthropic-compatible" },
    hideKey: "Hide key",
    dashscopeApiKey: "Aliyun Bailian API key",
    dashscopeApiKeyDesc:
      "Lets chat transcribe the narration of Xiaohongshu video notes (speech-to-text via Aliyun Bailian / DashScope; recommended). " +
      "Billed per audio duration; create a key at bailian.console.aliyun.com. " +
      "Stored in plaintext in this plugin's data.json, like the API key above.",
    siliconflowApiKey: "SiliconFlow API key",
    siliconflowApiKeyDesc:
      "Free fallback for speech-to-text, used when no Bailian key is set or the Bailian call fails. " +
      "The free model can be overloaded at peak times; create a key at cloud.siliconflow.cn. " +
      "Stored in plaintext in this plugin's data.json, like the API key above.",
  },
};
