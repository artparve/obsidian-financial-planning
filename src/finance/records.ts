import { getFrontMatterInfo, parseYaml, type TFile } from 'obsidian';
import { isCurrency, type Currency } from './money';

export const defaultDataRoot = 'Financial planning';
export const accountsFolder = 'Accounts';
export const entryFolders = {
	expense: 'Expenses',
	income: 'Income',
	transfer: 'Transfers',
} as const;

export type AccountKind = 'regular' | 'credit';

interface AccountBase {
	type: 'account';
	id: string;
	name: string;
	currency: Currency;
	bank?: string;
	opening_balance_minor: number;
	file: TFile;
}

export interface CreditAccount extends AccountBase {
	account_kind: 'credit';
	credit_limit_minor: number;
}

export type Account = (AccountBase & { account_kind: 'regular' }) | CreditAccount;

interface EntryBase {
	id: string;
	date: string;
	file: TFile;
}

export interface Payment extends EntryBase {
	type: 'expense' | 'income';
	amount_minor: number;
	currency: Currency;
	category: string;
	account_id: string;
	note?: string;
	spending_kind?: 'fixed' | 'variable';
}

export interface Transfer extends EntryBase {
	type: 'transfer';
	from_account_id: string;
	to_account_id: string;
	from_currency: Currency;
	to_currency: Currency;
	from_amount_minor: number;
	to_amount_minor: number;
	fee_minor: number;
	note?: string;
	service?: string;
}

export type Entry = Payment | Transfer;

export function localDate(): string {
	const today = new Date();
	const year = String(today.getFullYear()).padStart(4, '0');
	const month = String(today.getMonth() + 1).padStart(2, '0');
	const day = String(today.getDate()).padStart(2, '0');
	return `${year}-${month}-${day}`;
}

export function isEntryDate(value: unknown): value is string {
	if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
	const date = new Date(`${value}T00:00:00.000Z`);
	return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function getProperties(content: string): Record<string, unknown> | null {
	const frontmatter = getFrontMatterInfo(content);
	if (!frontmatter.exists) return null;
	try {
		const data: unknown = parseYaml(frontmatter.frontmatter);
		return data && typeof data === 'object' && !Array.isArray(data) ? data as Record<string, unknown> : null;
	} catch {
		return null;
	}
}

export function readAccount(file: TFile, data: Record<string, unknown> | null): Account | null {
	if (data?.type !== 'account' || !isText(data.id) || !isText(data.name) || !isCurrency(data.currency)
		|| !isMinorUnits(data.opening_balance_minor)) return null;
	const account: AccountBase = { type: 'account', id: data.id, name: data.name, currency: data.currency,
		opening_balance_minor: data.opening_balance_minor, file, bank: textField(data.bank) };
	if (data.account_kind === 'credit') {
		const limit = data.credit_limit_minor;
		return isMinorUnits(limit) && limit > 0 ? { ...account, account_kind: 'credit', credit_limit_minor: limit } : null;
	}
	return data.account_kind === undefined || data.account_kind === 'regular' ? { ...account, account_kind: 'regular' } : null;
}

export function readEntry(file: TFile, data: Record<string, unknown> | null): Entry | null {
	if (!data || !isText(data.id) || !isEntryDate(data.date)) return null;
	const { type, id, date } = data;
	if (type === 'income' || type === 'expense') {
		if (!isMinorUnits(data.amount_minor) || data.amount_minor <= 0 || !isCurrency(data.currency)
			|| !isText(data.category) || !isText(data.account_id)) return null;
		return { type, id, date, file, amount_minor: data.amount_minor,
			currency: data.currency, category: data.category, account_id: data.account_id, note: textField(data.note),
			spending_kind: data.spending_kind === 'fixed' || data.spending_kind === 'variable' ? data.spending_kind : undefined };
	}
	if (type !== 'transfer' || !isText(data.from_account_id) || !isText(data.to_account_id)
		|| data.from_account_id === data.to_account_id || !isCurrency(data.from_currency) || !isCurrency(data.to_currency)
		|| !isMinorUnits(data.from_amount_minor) || data.from_amount_minor <= 0
		|| !isMinorUnits(data.to_amount_minor) || data.to_amount_minor <= 0
		|| !isMinorUnits(data.fee_minor) || data.fee_minor < 0
		|| (data.from_currency === data.to_currency ? data.from_amount_minor !== data.to_amount_minor : data.from_currency !== 'RUB')) return null;
	return { type, id, date, file, from_account_id: data.from_account_id, to_account_id: data.to_account_id,
		from_currency: data.from_currency, to_currency: data.to_currency, from_amount_minor: data.from_amount_minor,
		to_amount_minor: data.to_amount_minor, fee_minor: data.fee_minor, note: textField(data.note), service: textField(data.service) };
}

function textField(value: unknown): string | undefined {
	return isText(value) ? value.trim() : undefined;
}

function isText(value: unknown): value is string {
	return typeof value === 'string' && Boolean(value.trim());
}

function isMinorUnits(value: unknown): value is number {
	return typeof value === 'number' && Number.isSafeInteger(value);
}
