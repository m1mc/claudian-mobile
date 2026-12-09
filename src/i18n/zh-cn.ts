import type { Strings } from "./types";

export const zhCn: Strings = {
  ribbon: {
    openChat: "打开 Claudian Mobile",
  },
  commands: {
    openChat: "打开对话",
  },
  chat: {
    placeholder: "向 Claudian 提问…",
    welcome: "有什么可以帮你？",
    newButtonAria: "开始一段新对话",
    sendButtonAria: "发送",
    stopButtonAria: "停止",
    modelMenuTitle: "模型",
    modelButtonAria: (model) => `模型：${model}`,
    modelUnset: "模型",
    effortMenuTitle: "思考强度",
    effortButtonAria: (effort) => `思考强度：${effort}`,
    effortNames: {
      low: "低",
      medium: "中",
      high: "高",
      xhigh: "很高",
      max: "最高",
    },
    missingApiKey: "请先在 Claudian Mobile 设置中填写 API 密钥。",
    historyButtonAria: "历史对话",
    optionsButtonAria: "对话选项",
    optionsTitle: "对话选项",
    noteChipAria: (path) => `随本条消息发送：${path}`,
    noteChipRemoveAria: "不附带这篇笔记",
    noteChipAdd: "当前笔记",
    layout: "布局",
    densityNames: {
      compact: "紧凑",
      comfortable: "宽松",
    },
    textSize: "文字大小",
    textSizeSmaller: "缩小文字",
    textSizeLarger: "放大文字",
    moreSettings: "全部设置…",
  },
  modal: {
    cancel: "取消",
  },
  history: {
    title: "历史对话",
    empty: "还没有保存的对话。",
    untitled: "未命名",
    deleteAria: "删除对话",
    confirmDeleteTitle: "删除对话",
    confirmDeleteMessage: (title) => `把“${title}”移到回收站？`,
    confirmDeleteAction: "删除",
    loadFailed: "无法读取这条对话记录。",
    saveFailed: (detail) => `对话保存失败：${detail}`,
  },
  prompt: {
    builtIn: "内置提示词",
    edit: "编辑",
    create: "新建",
    editorTitle: (name) => `系统提示词：${name}`,
    newTitle: "新建系统提示词",
    nameLabel: "名称",
    save: "保存",
    resetDefault: "恢复默认",
    saveFailed: (detail) => `提示词保存失败：${detail}`,
  },
  toolCall: {
    running: "执行中…",
    done: "完成",
    failed: "失败",
  },
  agent: {
    unknownApiError: "未知的 API 错误。",
    maxIterationsReached: (max) => `已达到 ${max} 轮工具调用上限，已停止。`,
    maxTokensReached: (max) =>
      `回复达到输出上限（${max} tokens，含思考过程）被截断。可发送"继续"，或在聊天选项里调高上限、降低思考强度。`,
    resuming: (attempt, max) => `连接中断，正在自动重连并续写（${attempt}/${max}）…`,
    networkError: (detail) =>
      `连接中断（${detail}）。iOS 在锁屏或 Obsidian 切到后台时会断开请求；也可能是服务器暂时无法访问。` +
      `已收到的内容已保留，重新发送即可继续。`,
  },
  api: {
    error: (status, type, detail) =>
      `API 请求出错 ${status}${type ? `（${type}）` : ""}${detail ? `：${detail}` : ""}`,
    noDetail: "接口未提供更多信息",
  },
  settings: {
    language: "界面语言",
    languageDesc: "Claudian Mobile 界面所使用的语言。侧边栏图标与命令面板中的名称会在插件重新加载后更新。",
    languageAuto: "跟随 Obsidian",
    apiKey: "API 密钥",
    apiKeyDesc:
      "以明文保存在本设备仓库配置文件夹下本插件的 data.json 里。" +
      "如果仓库会同步到其他设备，请不要使用你不愿意留在本设备上的密钥。",
    baseUrl: "接口地址",
    baseUrlDesc: (defaultUrl) =>
      "要调用的 Anthropic 兼容 Messages API 地址。可以指向任何实现了相同 /v1/messages 流式接口的" +
      "网关（例如 Anthropic 官方、DeepSeek、Kimi、GLM 或代理）。" +
      `默认值：${defaultUrl}`,
    model: "模型",
    modelDesc: "发送给上述接口的模型 ID。第三方接口通常使用自己的模型名称。",
    modelOptions: "模型列表",
    modelOptionsDesc: "每行一个模型 ID。输入框上方的模型按钮会列出这些选项，在那里选中的模型会写回上面的“模型”设置。",
    fetchModels: "获取模型列表",
    fetchModelsDesc:
      "向上方接口请求 /v1/models（接口路径下没有时自动改试域名根路径），并把返回的模型 ID 合并进「模型列表」。" +
      "只增不删——接口没列出的模型不代表不可用。",
    fetchModelsButton: "获取",
    fetchModelsFetching: "获取中…",
    fetchModelsResult: (added, total) => `接口返回 ${total} 个模型，新增 ${added} 个到模型列表。`,
    fetchModelsFailed: (detail) => `获取模型列表失败：${detail}`,
    testConnection: "测试连接",
    testConnectionDesc:
      "选择一个模型，向接口真实发送一条流式 \"hi\"（与聊天完全相同的代码路径）。" +
      "测试通过即代表该模型的流式对话可用；不代表其他模型也可用。",
    testConnectionButton: "测试",
    testModalTitle: "选择要测试的模型",
    testRunning: (model) => `正在测试 ${model}…`,
    testSuccess: (model) => `${model} 可用：接口已正常返回流式响应。`,
    testFailed: (model, detail) => `${model} 不可用：${detail}`,
    effort: "思考强度",
    effortDesc: "以 output_config.effort 发送，用于控制模型回答前思考的多少。",
    maxOutputTokens: "单轮输出上限（0 = 自动）",
    maxOutputTokensDesc:
      "模型每轮回复可生成的 token 数量上限，含思考过程。填 0 由模型自己决定何时结束：" +
      "只发送 131072 作为保险上限，接口不接受时自动调低。",
    maxIterations: "工具调用最大轮次",
    maxIterationsDesc: "单次回复最多可以进行多少轮工具调用的安全上限。",
    systemPrompt: "系统提示词",
    promptFolder: "提示词文件夹",
    promptFolderDesc: "存放系统提示词笔记的仓库文件夹，每篇笔记是一套提示词（忽略其 frontmatter）。可在对话选项中选择和编辑。",
    instructionsFile: "附加说明文件",
    instructionsFileDesc: "附加到每次系统提示词末尾的仓库文件（例如 AGENTS.md）。留空则不附加。文件越长，每次请求越长。",
    conversationFolder: "历史对话文件夹",
    conversationFolderDesc: "每次回复后对话会以笔记形式保存在这里，可从历史按钮重新打开。",
    includeActiveNote: "附带当前笔记",
    includeActiveNoteDesc:
      "发送消息时附带当前打开笔记的仓库路径（不含正文），模型需要时会用 read_note 自行读取。" +
      "输入框上方的笔记标签可以对单条消息取消附带。",
    density: "布局",
    densityDesc: "对话界面的间距。紧凑布局在手机屏幕上能显示更多内容。",
    openLocation: "打开位置",
    openLocationDesc:
      "对话视图在哪里打开。默认右侧边栏（与 Copilot 相同）；自动：手机上作为主区域标签页全屏打开，平板和电脑上在右侧边栏。" +
      "改动在下次打开时生效。",
    openLocationNames: { auto: "自动", sidebar: "右侧边栏", main: "主区域标签页" },
    feishu: "飞书",
    feishuDescConnected: (name) => (name ? `已连接（${name}）。` : "已连接。") + "对话中可以搜索并阅读你的飞书云文档。",
    feishuDescDisconnected:
      "连接飞书账号后，对话中即可搜索并阅读你的飞书云文档。" +
      "首次连接会自动创建一个个人飞书应用，过程中需要在浏览器里确认两次。" +
      "应用凭证与令牌和上方 API 密钥一样，以明文保存在本插件的 data.json 里。",
    feishuConnectButton: "连接",
    feishuDisconnectButton: "断开",
    feishuStageRegistering: "已在浏览器中打开飞书创建应用页面，请确认后回到这里。",
    feishuStageAuthorizing: "已在浏览器中打开飞书授权页面，请同意授权后回到这里。",
    feishuConnected: (name) => (name ? `飞书已连接（${name}）。` : "飞书已连接。"),
    feishuConnectFailed: (detail) => `飞书连接失败：${detail}`,
    feishuDisconnected: "已断开飞书连接。",
    tikhubApiKey: "TikHub API 密钥",
    tikhubApiKeyDesc:
      "填写后对话中可以通过 TikHub（tikhub.io）获取抖音视频详情、搜索小红书笔记。" +
      "按请求计费，密钥在 user.tikhub.io 创建。和上面的 API 密钥一样，以明文存放在本插件的 data.json 中。",
    revealKey: "显示密钥",
    providers: "其他服务",
    providersDesc: (count) =>
      `${count === 0 ? "尚未添加。" : `已配置 ${count} 个。`}上面主服务之外的服务（如 Gemini），它们的模型按服务分组列在同一个模型菜单里。`,
    providersManage: "管理",
    providersModalTitle: "其他服务",
    providersEmpty: "还没有其他服务，可在下方添加。",
    providerName: "名称",
    providerFormat: "接口格式",
    providerFormatNames: { anthropic: "Anthropic Messages", openai: "OpenAI Chat Completions" },
    providerBaseUrl: "接口地址",
    providerBaseUrlDesc: "OpenAI 兼容服务填到 /chat/completions 之前的部分。",
    providerApiKey: "API key",
    providerModels: "模型列表",
    providerModelsDesc: "每行一个模型 ID，会出现在模型菜单里。",
    providerDelete: "删除",
    providerAdd: "添加服务",
    providerAddDesc: "从预设开始，所有字段之后都可修改。",
    providerPresetNames: { gemini: "Gemini（Google AI Studio）", openai: "OpenAI 兼容", anthropic: "Anthropic 兼容" },
    hideKey: "隐藏密钥",
    dashscopeApiKey: "阿里云百炼 API 密钥",
    dashscopeApiKeyDesc:
      "填写后对话中可以把小红书视频笔记的原声转成逐字稿（语音识别，走阿里云百炼/DashScope，推荐）。" +
      "按音频时长计费，密钥在 bailian.console.aliyun.com 创建。和上面的 API 密钥一样，以明文存放在本插件的 data.json 中。",
    siliconflowApiKey: "SiliconFlow API 密钥",
    siliconflowApiKeyDesc:
      "语音识别的免费备用通道：未填写百炼密钥或百炼调用失败时使用。" +
      "免费模型高峰期可能过载报错，密钥在 cloud.siliconflow.cn 创建。和上面的 API 密钥一样，以明文存放在本插件的 data.json 中。",
  },
};
