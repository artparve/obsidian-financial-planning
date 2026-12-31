import { setIcon } from 'obsidian';
import { formatMoney, formatRate } from '../finance/money';
import { type Account, type Entry, type Transfer } from '../finance/records';
import { actionButton } from './fields';

export const operationLabels = { expense: 'Расход', income: 'Доход', transfer: 'Перевод' } as const;

export interface JournalActions {
	edit(entry: Entry): void;
	remove(entry: Entry): void;
}

export function renderJournal(
	parent: HTMLElement, entries: Entry[], accounts: Account[], actions: JournalActions | null,
): void {
	parent.empty();
	if (!entries.length) return;
	const byId = new Map(accounts.map((account) => [account.id, account]));
	const name = (id: string) => byId.get(id)?.name ?? 'Счёт недоступен';
	const list = parent.createEl('ul', { cls: 'fp-journal-list' });
	for (const entry of entries) {
		const row = list.createEl('li', { cls: `fp-operation fp-operation-${entry.type}` });
		const icon = row.createDiv({ cls: 'fp-operation-icon', attr: { 'aria-hidden': 'true' } });
		setIcon(icon, entry.type === 'expense' ? 'arrow-up-right' : entry.type === 'income' ? 'arrow-down-left' : 'arrow-left-right');

		const description = row.createDiv({ cls: 'fp-operation-description' });
		const isTransfer = entry.type === 'transfer';
		const title = isTransfer ? transferTitle(entry, byId) : entry.category;
		description.createEl('strong', { text: title });
		description.createDiv({
			cls: 'fp-muted',
			text: isTransfer ? `${name(entry.from_account_id)} → ${name(entry.to_account_id)}` : name(entry.account_id),
		});
		if (isTransfer) {
			const details = [];
			if (entry.to_currency !== entry.from_currency) details.push(formatRate(entry.from_amount_minor, entry.to_amount_minor));
			if (entry.fee_minor) details.push(`комиссия ${formatMoney(entry.fee_minor, entry.from_currency)}`);
			if (entry.service) details.push(entry.service);
			if (details.length) description.createDiv({ cls: 'fp-muted', text: details.join(' · ') });
		}
		if (entry.note) description.createDiv({ cls: 'fp-muted', text: entry.note });

		const value = row.createDiv({ cls: 'fp-operation-value' });
		if (isTransfer) {
			value.createEl('strong', { text: `${formatMoney(entry.from_amount_minor, entry.from_currency)} → ${formatMoney(entry.to_amount_minor, entry.to_currency)}` });
		} else {
			const amount = formatMoney(entry.type === 'expense' ? -entry.amount_minor : entry.amount_minor, entry.currency);
			value.createEl('strong', { text: entry.type === 'income' ? `+${amount}` : amount });
		}
		value.createEl('time', {
			cls: 'fp-muted', text: `${entry.date.slice(8, 10)}.${entry.date.slice(5, 7)}.${entry.date.slice(0, 4)}`,
			attr: { datetime: entry.date },
		});
		if (actions) {
			const menu = row.createDiv({ cls: 'fp-operation-actions' });
			actionButton(menu, 'Редактировать операцию', 'pencil', () => actions.edit(entry), { iconOnly: true });
			actionButton(menu, 'Удалить операцию', 'trash-2', () => actions.remove(entry), { iconOnly: true, danger: true });
		}
	}
}

export function matchesEntry(entry: Entry, account: string, type: string, query: string, accounts: ReadonlyMap<string, Account>): boolean {
	if (type && entry.type !== type) return false;
	const ids = entry.type === 'transfer' ? [entry.from_account_id, entry.to_account_id] : [entry.account_id];
	if (account && !ids.includes(account)) return false;
	if (!query) return true;
	const description = entry.type === 'transfer' ? `${operationLabels.transfer} ${transferTitle(entry, accounts)}` : `${entry.category} ${operationLabels[entry.type]}`;
	return [description, entry.note, entry.type === 'transfer' ? entry.service : '', ...ids.map((id) => accounts.get(id)?.name ?? '')]
		.join(' ').toLocaleLowerCase('ru').includes(query);
}

function transferTitle(entry: Transfer, accounts: ReadonlyMap<string, Account>): string {
	return accounts.get(entry.to_account_id)?.account_kind === 'credit' ? 'Погашение кредитки' : operationLabels.transfer;
}
