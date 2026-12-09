import { App, Modal, Notice, Setting } from "obsidian";

import { fetchModels, testConnection } from "@/core/AnthropicClient";
import { fetchChatModels } from "@/core/OpenAIClient";
import type { ProviderPreset } from "@/core/providers";
import { newProviderId, PROVIDER_PRESETS } from "@/core/providers";
import { parseModelOptions } from "@/core/settingsModel";
import type { AgentSettings, ProviderConfig, ProviderFormat } from "@/core/types";
import { PROVIDER_FORMATS } from "@/core/types";
import { t } from "@/i18n";

import { ModelTestModal } from "./ModelTestModal";

interface ProvidersHost {
  readonly settings: AgentSettings;
  saveSettings(): Promise<void>;
}

/** Adds, edits and removes the services listed beside the main one. */
export class ProvidersModal extends Modal {
  constructor(
    app: App,
    private readonly host: ProvidersHost,
    private readonly onChanged: () => void,
  ) {
    super(app);
  }

  onOpen(): void {
    this.titleEl.setText(t().settings.providersModalTitle);
    this.render();
  }

  onClose(): void {
    this.contentEl.empty();
    this.onChanged();
  }

  private async save(): Promise<void> {
    await this.host.saveSettings();
  }

  private render(): void {
    const s = t().settings;
    const { contentEl } = this;
    contentEl.empty();
    const providers = this.host.settings.providers;
    if (providers.length === 0) contentEl.createEl("p", { text: s.providersEmpty, cls: "setting-item-description" });
    for (const provider of providers) this.renderProvider(contentEl, provider);

    let preset: ProviderPreset = "gemini";
    new Setting(contentEl)
      .setName(s.providerAdd)
      .setDesc(s.providerAddDesc)
      .setHeading()
      .addDropdown((dropdown) => {
        for (const key of Object.keys(PROVIDER_PRESETS) as ProviderPreset[]) dropdown.addOption(key, s.providerPresetNames[key]);
        dropdown.setValue(preset).onChange((value) => (preset = value as ProviderPreset));
      })
      .addButton((button) =>
        button
          .setCta()
          .setButtonText(s.providerAdd)
          .onClick(async () => {
            const base = PROVIDER_PRESETS[preset];
            providers.push({ id: newProviderId(), name: base.name, format: base.format, baseUrl: base.baseUrl, apiKey: "", models: [] });
            await this.save();
            this.render();
          }),
      );
  }

  private renderProvider(container: HTMLElement, provider: ProviderConfig): void {
    const s = t().settings;
    const section = container.createDiv({ cls: "claudian-mobile-provider" });
    const heading = new Setting(section).setName(provider.name).setHeading();

    new Setting(section).setName(s.providerName).addText((text) =>
      text.setValue(provider.name).onChange(async (value) => {
        provider.name = value.trim() || provider.id;
        heading.setName(provider.name);
        await this.save();
      }),
    );
    new Setting(section).setName(s.providerFormat).addDropdown((dropdown) => {
      for (const format of PROVIDER_FORMATS) dropdown.addOption(format, s.providerFormatNames[format]);
      dropdown.setValue(provider.format).onChange(async (value) => {
        provider.format = value as ProviderFormat;
        await this.save();
      });
    });
    new Setting(section)
      .setName(s.providerBaseUrl)
      .setDesc(s.providerBaseUrlDesc)
      .addText((text) =>
        text.setValue(provider.baseUrl).onChange(async (value) => {
          provider.baseUrl = value.trim();
          await this.save();
        }),
      );
    new Setting(section).setName(s.providerApiKey).addText((text) => {
      text.inputEl.type = "password";
      text.setValue(provider.apiKey).onChange(async (value) => {
        provider.apiKey = value.trim();
        await this.save();
      });
    });
    let modelsArea: HTMLTextAreaElement | null = null;
    new Setting(section)
      .setName(s.providerModels)
      .setDesc(s.providerModelsDesc)
      .addTextArea((text) => {
        text.inputEl.rows = 4;
        modelsArea = text.inputEl;
        text.setValue(provider.models.join("\n")).onChange(async (value) => {
          provider.models = parseModelOptions(value);
          await this.save();
        });
      });

    new Setting(section)
      .addButton((button) =>
        button.setButtonText(s.fetchModelsButton).onClick(async () => {
          if (!provider.apiKey) return void new Notice(t().chat.missingApiKey);
          button.setDisabled(true).setButtonText(s.fetchModelsFetching);
          try {
            const opts = { apiKey: provider.apiKey, baseUrl: provider.baseUrl };
            const ids = provider.format === "openai" ? await fetchChatModels(opts) : await fetchModels(opts);
            const before = provider.models.length;
            provider.models = [...provider.models, ...ids.filter((id) => !provider.models.includes(id))];
            await this.save();
            if (modelsArea) modelsArea.value = provider.models.join("\n");
            new Notice(s.fetchModelsResult(provider.models.length - before, ids.length));
          } catch (err) {
            new Notice(s.fetchModelsFailed(err instanceof Error ? err.message : String(err)));
          } finally {
            button.setDisabled(false).setButtonText(s.fetchModelsButton);
          }
        }),
      )
      .addButton((button) =>
        button.setButtonText(s.testConnectionButton).onClick(() => {
          if (!provider.apiKey) return void new Notice(t().chat.missingApiKey);
          if (provider.models.length === 0) return void new Notice(t().chat.modelUnset);
          new ModelTestModal(this.app, provider.models, (model) =>
            testConnection({
              format: provider.format,
              apiKey: provider.apiKey,
              baseUrl: provider.baseUrl,
              model,
              effort: this.host.settings.effort,
            }),
          ).open();
        }),
      )
      .addButton((button) =>
        button
          .setWarning()
          .setButtonText(s.providerDelete)
          .onClick(async () => {
            const settings = this.host.settings;
            settings.providers = settings.providers.filter((p) => p !== provider);
            // The active model belonged to it: fall back to the main service.
            if (settings.providerId === provider.id) {
              settings.providerId = "";
              settings.model = settings.modelOptions[0] ?? "";
            }
            await this.save();
            this.render();
          }),
      );
  }
}
