# Claudian Mobile

A minimal AI writing and knowledge agent for your Obsidian vault. It calls the Anthropic Messages API directly from the client, so it works on Obsidian mobile (Android/iOS) as well as on desktop — no Node.js, no local CLI, no companion server.

## Features

- Chat panel in the right sidebar, with streaming replies.
- The agent can act on your vault through a small set of tools:
  - `read_note` — read a note's content
  - `write_note` — replace a note's full content
  - `patch_note` — apply a targeted edit to part of a note
  - `create_note` — create a new note
  - `search_vault` — full-text search across the vault
  - `list_files` — list files and folders
- Tool calls are rendered inline, and edits are shown as a diff before they land.
- Model and reasoning effort can be switched from the composer, without opening settings.
- The composer's options button opens a panel with every chat setting (model, reasoning effort, current-note attachment, layout, text size, output and tool-loop limits, endpoint, key, system prompt, language).
- The open note can ride along with each message as a chip above the input. Only its vault path is sent; the model reads the note with `read_note` when the request needs it. Tap × on the chip to leave it out of one message, or turn the default off in the options.
- Compact (default) and comfortable layouts.
- Choose where the chat opens: the right sidebar (default), a main-area tab, or automatic (a full-screen tab on phones, the sidebar elsewhere).
- The output limit defaults to automatic (0): the model decides when to stop, under a 131072-token safety ceiling that is lowered automatically if the endpoint refuses it.
- A dropped connection is retried automatically (up to twice): the request is resent, or, when part of the reply already arrived, a hidden "continue" picks it up where it stopped.
- A reply cut off at the output limit, or by a dropped connection, keeps what already arrived and says why, so "continue" picks up from there.
- Conversation history: each conversation is saved after every reply as a Markdown note (default folder `claudian/conversations`), with a readable transcript and the exact message list in a hidden comment. The history button lists them; tap one to continue it, or delete it to the trash. Starting a new conversation no longer discards the old one.
- System prompts: keep any number of prompts as notes in a folder (default `claudian/system-prompts`), pick one from the chat options, and view or edit it (or the built-in prompt) in a full-screen editor. A vault instructions file such as `AGENTS.md` can be appended to every prompt; it is off by default.
- Interface available in English and Simplified Chinese; by default it follows Obsidian's own language.
- All paths are normalized and confined to the vault; the plugin cannot read or write outside it.
- Works with any endpoint that implements the Anthropic `/v1/messages` streaming API, so you can point it at a proxy or a compatible third-party gateway.
- **Other services** (Settings → Other services) adds more endpoints next to the main one, in either the Anthropic Messages or the OpenAI Chat Completions format, with a Gemini (Google AI Studio) preset. Their models appear in the same model menu, grouped by service, and you can switch mid-conversation. Requests a service answers with 429 or 503 (common on free tiers) are retried briefly before an error is shown.

## Requirements and network use

This plugin requires an account with a third-party AI provider:

- By default it sends your prompts, and the content of the notes the agent reads or edits, to the **Anthropic API** (`https://api.anthropic.com`) using an API key you supply. See Anthropic's [privacy policy](https://www.anthropic.com/legal/privacy) and [terms](https://www.anthropic.com/legal/consumer-terms).
- If you change **Base URL** in the settings, requests go to that endpoint instead. Whatever you point it at receives the same data.
- Each service under **Other services** receives the same data when one of its models is selected. Free API tiers may use what you send to train models; check the service's terms (for Gemini, the [Gemini API terms](https://ai.google.dev/gemini-api/terms)).
- No other network requests are made. There is no telemetry.
- Saved conversations are ordinary notes in your vault, so they travel with whatever syncs it. Exclude the history folder (and this plugin's `data.json`) from Git or other sync if you don't want them shared.
- Usage of the API is billed to your own account by your provider.

Your API key is stored in plaintext in `.obsidian/plugins/claudian-mobile/data.json` inside your vault. If your vault is synced or shared, the key travels with it — use a key you are comfortable having on every device that syncs the vault.

## Setup

1. Install the plugin (see below) and enable it.
2. Open **Settings → Claudian Mobile** and paste your Anthropic API key (`sk-ant-...`). You can create one at [console.anthropic.com](https://console.anthropic.com/).
3. Optionally adjust the interface language, model, model list, reasoning effort, base URL, output token limit, tool-iteration cap, and system prompt.
4. Open the chat with the ribbon icon (bot) or the **Claudian Mobile: Open chat** command.

## Installation

### From the community plugin list

Not yet available — this plugin is pending review.

### Manual installation

1. Download `main.js`, `manifest.json`, and `styles.css` from the [latest release](https://github.com/Charlesxiaomi/claudian-mobile/releases/latest).
2. Put them in `<your vault>/.obsidian/plugins/claudian-mobile/`.
3. Reload Obsidian and enable the plugin under **Settings → Community plugins**.

### Via BRAT

Install [BRAT](https://github.com/TfTHacker/obsidian42-brat) and add the beta plugin `Charlesxiaomi/claudian-mobile`.


### This fork

This is a fork of [Charlesxiaomi/claudian-mobile](https://github.com/Charlesxiaomi/claudian-mobile) that adds the options panel, the current-note chip, the compact layout, conversation history and the system prompt library. To use it with BRAT, add the beta plugin `m1mc/claudian-mobile` instead. It keeps the plugin id `claudian-mobile`, so it replaces the upstream install and keeps its settings and conversation.

## Development

```bash
npm install
npm run dev        # watch build
npm run build      # production build
npm test           # jest unit tests
npm run typecheck
npm run lint
```

Set `OBSIDIAN_VAULT=/path/to/vault` to have the build copy `main.js`, `manifest.json`, and `styles.css` straight into that vault's plugin folder.

## Releasing

Releases are built by GitHub Actions; the trigger is a version tag.

```bash
npm version patch   # or minor / major
git push --follow-tags
```

`npm version` bumps `package.json`, then a `version` hook syncs `manifest.json`
and adds the new entry to `versions.json`, so all three land in the version
commit that npm tags. Tags are bare version numbers (`0.2.0`, no `v` prefix) —
that is what Obsidian's installer and BRAT expect.

Pushing the tag runs [`.github/workflows/release.yml`](.github/workflows/release.yml):
it typechecks, lints, tests, builds, verifies the tag matches `manifest.json`,
and publishes a release with `main.js`, `manifest.json`, and `styles.css`
attached. Those build outputs are deliberately not committed to the repo — a
release is the only place they are published, so cloning the repo alone is not
enough to run the plugin.

## License

[MIT](LICENSE)
