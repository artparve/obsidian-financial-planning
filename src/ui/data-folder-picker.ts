import { Modal, prepareFuzzySearch, setIcon, type App, type TFolder } from 'obsidian';
import { defaultDataRoot } from '../finance/records';
import { inputField } from './fields';

export type SaveDataFolder = (path: string, folder?: TFolder) => Promise<void>;

export class DataFolderModal extends Modal {
	constructor(app: App, private readonly save: SaveDataFolder, private readonly onSaved?: () => void) {
		super(app);
		this.setTitle('Выбрать папку данных');
		this.modalEl.addClass('fp-modal');
	}

	onOpen(): void {
		renderDataFolderPicker(this.contentEl, this.app, this.save, () => this.close(), () => {
			this.close();
			this.onSaved?.();
		});
	}

	onClose(): void {
		this.contentEl.empty();
	}

	dismiss(): void {
		if (this.contentEl.childElementCount) this.close();
	}
}

export function renderDataFolderPicker(
	parent: HTMLElement, app: App, save: SaveDataFolder, onCancel: () => void, onSaved: () => void,
): void {
	const picker = parent.createDiv({ cls: 'fp-folder-picker' });
	const controls = picker.createDiv({ cls: 'fp-form' });
	const errorEl = picker.createDiv({ cls: 'fp-form-error', attr: { role: 'alert' } });
	const folders = app.vault.getAllFolders(false).sort((a, b) => a.path.localeCompare(b.path, 'ru'));
	let busy = false;

	async function select(path: string, button: HTMLButtonElement, folder?: TFolder): Promise<void> {
		if (busy) return;
		busy = true;
		button.disabled = true;
		picker.setAttribute('aria-busy', 'true');
		errorEl.setText('');
		try {
			await save(path, folder);
			if (picker.isConnected) onSaved();
		} catch (error) {
			errorEl.setText(error instanceof Error ? error.message : 'Не удалось сохранить папку данных.');
		} finally {
			busy = false;
			button.disabled = false;
			picker.removeAttribute('aria-busy');
		}
	}

	function browse(value = ''): void {
		controls.empty();
		errorEl.setText('');
		const search = inputField(controls, 'Поиск папки', value, 'search', 'Название или путь');
		const list = controls.createDiv({ cls: 'fp-folder-list', attr: { role: 'group', 'aria-label': 'Папки хранилища' } });
		const actions = controls.createDiv({ cls: 'fp-form-footer' });
		const cancel = actions.createEl('button', { text: 'Отмена', attr: { type: 'button' } });
		cancel.onclick = onCancel;
		const create = actions.createEl('button', { text: 'Создать папку…', attr: { type: 'button' } });
		create.onclick = () => { if (!busy) createFolder(search.value); };
		const update = () => {
			list.empty();
			const matches = findFolders(folders, search.value);
			if (!matches.length) list.createDiv({ cls: 'fp-empty', text: 'Папки не найдены.' });
			for (const folder of matches) {
				const row = list.createEl('button', { cls: 'fp-folder-option', attr: { type: 'button', 'aria-label': folder.path } });
				setIcon(row.createSpan({ cls: 'fp-button-icon', attr: { 'aria-hidden': 'true' } }), 'folder');
				const title = row.createSpan();
				title.createSpan({ text: folder.name });
				if (folder.name !== folder.path) title.createSpan({ cls: 'fp-muted', text: folder.path });
				row.onclick = () => { void select(folder.path, row, folder); };
			}
		};
		search.oninput = update;
		update();
		search.focus();
	}

	function createFolder(previousSearch: string): void {
		controls.empty();
		errorEl.setText('');
		const form = controls.createEl('form', { cls: 'fp-form' });
		const path = inputField(form, 'Путь внутри хранилища', previousSearch.trim() || defaultDataRoot, 'text', 'Бюджет/Журнал');
		const actions = form.createDiv({ cls: 'fp-form-footer' });
		const back = actions.createEl('button', { text: 'К списку папок', attr: { type: 'button' } });
		back.onclick = () => { if (!busy) browse(previousSearch); };
		const submit = actions.createEl('button', { cls: 'mod-cta', text: 'Создать и использовать', attr: { type: 'submit' } });
		form.onsubmit = (event) => {
			event.preventDefault();
			void select(path.value, submit);
		};
		path.focus();
	}

	browse();
}

function findFolders(folders: TFolder[], value: string): TFolder[] {
	const query = value.trim();
	if (!query) return folders.slice(0, 50);
	const search = prepareFuzzySearch(query);
	return folders.flatMap((folder) => {
		const match = search(folder.path);
		return match ? [{ folder, score: match.score }] : [];
	}).sort((a, b) => b.score - a.score).slice(0, 50).map(({ folder }) => folder);
}
