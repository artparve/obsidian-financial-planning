import { normalizePath, PluginSettingTab, Setting, type Plugin } from 'obsidian';
import { renderDataFolderPicker, type SaveDataFolder } from './ui/data-folder-picker';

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
		private readonly saveDataRoot: SaveDataFolder,
	) {
		super(plugin.app, plugin);
	}

	getSettingDefinitions() {
		return [{
			name: 'Папка данных',
			desc: 'Папка для счетов, операций и лимитов бюджета.',
			render: (setting: Setting) => this.renderStorageSetting(setting),
		}];
	}

	display(): void {
		this.containerEl.empty();
		this.renderStorageSetting(new Setting(this.containerEl).setName('Папка данных'));
	}

	private renderStorageSetting(storage: Setting): void {
		storage.setClass('fp-data-root-setting');
		const updateDescription = () => {
			storage.setDesc(this.settings.dataRoot || 'Выберите папку для счетов, операций и лимитов.');
			if (this.settings.dataRoot) storage.descEl.createDiv({ text: 'При смене папки заметки остаются на прежнем месте.' });
		};
		updateDescription();
		const picker = storage.settingEl.createDiv({ cls: 'fp-data-root-picker' });
		storage.addButton((button) => button.setButtonText('Выбрать').onClick(() => {
			if (picker.childElementCount) return;
			const close = () => {
				picker.empty();
				button.buttonEl.focus();
			};
			renderDataFolderPicker(picker, this.app, this.saveDataRoot, close, () => {
				updateDescription();
				close();
			});
		}));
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
