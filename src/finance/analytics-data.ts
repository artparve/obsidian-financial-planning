import { type TFile } from 'obsidian';
import { type Currency } from './money';
import { type Snapshot } from './ledger';

export interface AnalyticOperation {
	date: string;
	type: 'expense' | 'income' | 'transfer';
	currency: Currency;
	amount: bigint;
	account: string;
	category: string;
	note: string;
	file: TFile;
	credit?: { account: string; currency: Currency; amount: bigint };
	fee?: bigint;
	service?: string;
}

export interface AnalyticsData extends Snapshot {
	operations: AnalyticOperation[];
}

export function collectAnalytics(snapshot: Snapshot): AnalyticsData {
	const operations = snapshot.entries.map((entry): AnalyticOperation => {
		if (entry.type === 'transfer') {
			return {
				type: 'transfer', currency: entry.from_currency, amount: BigInt(entry.from_amount_minor),
				account: entry.from_account_id, date: entry.date, file: entry.file, note: entry.note ?? '',
				category: '', fee: BigInt(entry.fee_minor), service: entry.service,
				credit: { account: entry.to_account_id, currency: entry.to_currency, amount: BigInt(entry.to_amount_minor) },
			};
		}
		return {
			type: entry.type, currency: entry.currency, amount: BigInt(entry.amount_minor), category: entry.category,
			account: entry.account_id, date: entry.date, file: entry.file, note: entry.note ?? '',
		};
	});
	operations.sort((a, b) => a.date.localeCompare(b.date));
	return { ...snapshot, operations };
}
