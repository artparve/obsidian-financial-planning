import { normalizePath, PluginSettingTab, Setting, type Plugin } from 'obsidian';

export interface FinanceSettings {
	dataRoot: string;
}

export async function loadFinanceSettings(plugin: Plugin): Promise<FinanceSettings> {
	const data = await plugin.loadData() as Partial<FinanceSettings> | null;
	return { dataRoot: normalizeFolder(data?.dataRoot ?? '') ?? '' };
}

export class FinanceSettingsTab extends PluginSettingTab {
	constructor(
		plugin: Plugin,
		private readonly settings: FinanceSettings,
		private readonly chooseDataRoot: () => void,
	) {
		super(plugin.app, plugin);
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();
		const storage = new Setting(containerEl).setName('Папка данных')
			.setDesc(this.settings.dataRoot || 'Выберите папку для счетов, операций и лимитов.');
		if (!this.settings.dataRoot) storage.addButton((button) => button.setButtonText('Выбрать').onClick(this.chooseDataRoot));
	}
}

export function normalizeFolder(value: unknown): string | null {
	if (typeof value !== 'string') return null;
	const path = value.trim();
	if (!path) return '';
	if (/^(?:[/\\]|[a-z]:)|(?:^|[/\\])\.\.(?:[/\\]|$)/i.test(path)) return null;
	const normalized = normalizePath(path);
	return normalized && normalized !== '.' && normalized !== '/' ? normalized : null;
}
