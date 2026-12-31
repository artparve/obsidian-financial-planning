import { Modal, Platform, type App } from 'obsidian';

type SaveEntry = () => Promise<void | (() => void)>;
type ConfigureForm = (form: HTMLFormElement) => SaveEntry | null | Promise<SaveEntry | null>;

export class EntryModal extends Modal {
	private form: HTMLFormElement | null = null;
	private stopTrackingViewport?: () => void;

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
			if (Platform.isMobile) this.stopTrackingViewport = this.trackViewport(form);
			form.querySelector('input')?.focus();
		} catch (error) {
			form.createDiv({ cls: 'fp-form-error', text: errorMessage(error, 'Не удалось открыть форму.'), attr: { role: 'alert' } });
		}
	}

	onClose(): void {
		this.stopTrackingViewport?.();
		this.stopTrackingViewport = undefined;
		if (this.form) this.form.onsubmit = null;
		this.form = null;
		this.contentEl.empty();
	}

	dismiss(): void {
		if (this.form) this.close();
	}

	private trackViewport(form: HTMLFormElement): (() => void) | undefined {
		const win = form.ownerDocument.defaultView;
		if (!win) return;
		const viewport = win.visualViewport;
		let frame = 0;
		this.containerEl.addClass('fp-mobile-entry');
		const fit = () => {
			this.containerEl.style.setProperty('--fp-entry-height', `${viewport?.height ?? win.innerHeight}px`);
			this.containerEl.style.setProperty('--fp-entry-top', `${viewport?.offsetTop ?? 0}px`);
		};
		const update = () => {
			fit();
			win.cancelAnimationFrame(frame);
			frame = win.requestAnimationFrame(() => {
				const focused = form.ownerDocument.activeElement;
				if (focused && form.contains(focused) && focused.matches('input, textarea')) {
					focused.scrollIntoView({ block: 'nearest', inline: 'nearest' });
				}
			});
		};
		viewport?.addEventListener('resize', update);
		viewport?.addEventListener('scroll', fit);
		win.addEventListener('resize', update);
		form.addEventListener('focusin', update);
		update();
		return () => {
			viewport?.removeEventListener('resize', update);
			viewport?.removeEventListener('scroll', fit);
			win.removeEventListener('resize', update);
			form.removeEventListener('focusin', update);
			win.cancelAnimationFrame(frame);
			this.containerEl.removeClass('fp-mobile-entry');
			this.containerEl.style.removeProperty('--fp-entry-height');
			this.containerEl.style.removeProperty('--fp-entry-top');
		};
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
