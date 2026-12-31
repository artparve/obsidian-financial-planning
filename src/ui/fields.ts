import { setIcon } from 'obsidian';
import { type Account } from '../finance/records';

export function inputField(
	parent: HTMLElement, label: string, value = '', type = 'text', placeholder?: string,
): HTMLInputElement {
	const field = parent.createEl('label', { cls: 'fp-field' });
	field.createSpan({ text: label });
	const input = field.createEl('input', { type, value, attr: { 'aria-label': label } });
	if (placeholder) input.placeholder = placeholder;
	return input;
}

export function selectField(parent: HTMLElement, label: string): HTMLSelectElement {
	const field = parent.createEl('label', { cls: 'fp-field' });
	field.createSpan({ text: label });
	return field.createEl('select', { cls: 'dropdown', attr: { 'aria-label': label } });
}

export function monthField(parent: HTMLElement, label: string, value: string): HTMLInputElement {
	return inputField(parent, label, value, 'month', 'ГГГГ-ММ');
}

export function amountField(parent: HTMLElement, label: string, value: string, unit: string): {
	input: HTMLInputElement;
	unit: HTMLSpanElement;
} {
	const field = parent.createEl('label', { cls: 'fp-field' });
	field.createSpan({ text: label });
	const control = field.createDiv({ cls: 'fp-amount-input' });
	const input = control.createEl('input', { value, attr: { 'aria-label': label, inputmode: 'decimal', placeholder: '0,00' } });
	return { input, unit: control.createSpan({ text: unit, attr: { 'aria-hidden': 'true' } }) };
}

export function accountField(
	parent: HTMLElement, label: string, accounts: Account[], selected: string, accountAction?: () => void,
): HTMLSelectElement {
	const row = parent.createDiv({ cls: 'fp-account-field' });
	const select = selectField(row, label);
	fillAccounts(select, accounts, selected);
	if (accountAction) actionButton(row, 'Добавить счёт', 'plus', accountAction, { iconOnly: true });
	return select;
}

export function fillAccounts(select: HTMLSelectElement, accounts: Account[], selected: string): void {
	select.empty();
	select.add(new Option('Выберите счёт', ''));
	for (const item of accounts) {
		const duplicate = accounts.some((other) => other !== item && other.name === item.name && other.currency === item.currency);
		const label = `${item.name} · ${item.currency}${item.account_kind === 'credit' ? ' · Кредитка' : ''}`;
		select.add(new Option(duplicate ? `${label} · ${item.id.slice(-8)}` : label, item.id));
	}
	select.value = accounts.some((item) => item.id === selected) ? selected : '';
}

export function actionButton(
	parent: HTMLElement, label: string, icon: string, onClick: () => void,
	options: { primary?: boolean; iconOnly?: boolean; danger?: boolean } = {},
): HTMLButtonElement {
	const button = parent.createEl('button', {
		cls: options.primary ? 'fp-action mod-cta' : 'fp-action',
		attr: { type: 'button', 'aria-label': label },
	});
	if (options.iconOnly) {
		button.addClass('fp-icon-button');
		button.title = label;
	}
	if (options.danger) button.addClass('fp-danger');
	const iconEl = button.createSpan({ cls: 'fp-button-icon', attr: { 'aria-hidden': 'true' } });
	setIcon(iconEl, icon);
	if (!options.iconOnly) button.createSpan({ text: label });
	button.onclick = () => onClick();
	return button;
}
