import { Modal, type App } from 'obsidian';

type SaveEntry = () => Promise<void | (() => void)>;
type ConfigureForm = (form: HTMLFormElement) => SaveEntry | null | Promise<SaveEntry | null>;

export class EntryModal extends Modal {
	private form: HTMLFormElement | null = null;

	constructor(
		app: App,
		title: string,
		private readonly onSaved: () => void,
		private readonly configureForm: ConfigureForm,
		private readonly action = { label: 'Сохранить', pending: 'Сохранение…', style: 'mod-cta' },
	) {
		super(app);
		this.setTitle(title);
		this.modalEl.addClass('fp-modal');
	}

	async onOpen(): Promise<void> {
		const form = this.contentEl.createEl('form', { cls: 'fp-form' });
		this.form = form;

		try {
			const save = await this.configureForm(form);
			if (!save || this.form !== form) return;

			const errorMessage = form.createDiv({ cls: 'fp-form-error', attr: { role: 'alert' } });
			const footer = form.createDiv({ cls: 'fp-form-footer' });
			const cancel = footer.createEl('button', { text: 'Отмена', attr: { type: 'button' } });
			cancel.onclick = () => this.close();
			const button = footer.createEl('button', { cls: this.action.style, text: this.action.label, attr: { type: 'submit' } });
			form.onsubmit = (event) => {
				event.preventDefault();
				if (button.disabled) return;
				button.disabled = true;
				button.setText(this.action.pending);
				form.setAttribute('aria-busy', 'true');
				errorMessage.setText('');
				void this.save(form, save, errorMessage).finally(() => {
					if (this.form !== form) return;
					button.disabled = false;
					button.setText(this.action.label);
					form.removeAttribute('aria-busy');
				});
			};
			form.querySelector('input')?.focus();
		} catch (error) {
			form.createDiv({ cls: 'fp-form-error', text: errorMessage(error, 'Не удалось открыть форму.'), attr: { role: 'alert' } });
		}
	}

	onClose(): void {
		if (this.form) this.form.onsubmit = null;
		this.form = null;
		this.contentEl.empty();
	}

	dismiss(): void {
		if (this.form) this.close();
	}

	private async save(form: HTMLFormElement, save: SaveEntry, error: HTMLElement): Promise<void> {
		let next: void | (() => void);
		try {
			next = await save();
		} catch (cause) {
			error.setText(errorMessage(cause, 'Не удалось сохранить запись.'));
			return;
		}
		const wasOpen = this.form === form;
		if (wasOpen) this.close();
		this.onSaved();
		if (wasOpen) next?.();
	}
}

function errorMessage(error: unknown, fallback: string): string {
	return error instanceof Error ? error.message : fallback;
}
