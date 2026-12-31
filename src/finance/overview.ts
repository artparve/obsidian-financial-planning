import { type Snapshot } from './ledger';
import { type Currency } from './money';
import { type Entry } from './records';

export interface CurrencyTotal {
	currency: Currency;
	balance: bigint;
	income: bigint;
	expense: bigint;
}

export function overview(snapshot: Snapshot, month: string): {
	balances: Map<string, bigint>;
	totals: CurrencyTotal[];
	entries: Entry[];
} {
	const accounts = new Map(snapshot.accounts.map((account) => [account.id, account]));
	const balances = new Map(snapshot.accounts.map((account) => [account.id, BigInt(account.opening_balance_minor)]));
	const anchors = new Map<string, string>();
	for (const point of snapshot.snapshots) {
		const previous = anchors.get(point.accountId);
		if (accounts.get(point.accountId)?.currency !== point.currency || (previous && point.date < previous)) continue;
		anchors.set(point.accountId, point.date);
		balances.set(point.accountId, BigInt(point.amount));
	}
	const totals: Record<Currency, CurrencyTotal> = {
		RUB: { currency: 'RUB', balance: 0n, income: 0n, expense: 0n },
		USD: { currency: 'USD', balance: 0n, income: 0n, expense: 0n },
	};
	const usedCurrencies = new Set(snapshot.accounts.map((account) => account.currency));
	const monthly = [];

	const changeBalance = (id: string, currency: Currency, date: string, amount: bigint) => {
		const previous = balances.get(id);
		const account = accounts.get(id);
		if (previous !== undefined && account?.currency === currency && date >= (anchors.get(id) ?? '')) {
			balances.set(id, previous + amount);
		}
	};

	for (const entry of snapshot.entries) {
		const inMonth = entry.date.startsWith(month + '-');
		if (inMonth) monthly.push(entry);
		if (entry.type === 'transfer') {
			const fee = BigInt(entry.fee_minor);
			changeBalance(entry.from_account_id, entry.from_currency, entry.date, -BigInt(entry.from_amount_minor) - fee);
			changeBalance(entry.to_account_id, entry.to_currency, entry.date, BigInt(entry.to_amount_minor));
			if (inMonth) {
				totals[entry.from_currency].expense += fee;
				usedCurrencies.add(entry.from_currency);
				usedCurrencies.add(entry.to_currency);
			}
			continue;
		}

		const amount = BigInt(entry.amount_minor);
		changeBalance(entry.account_id, entry.currency, entry.date, entry.type === 'income' ? amount : -amount);
		if (inMonth) {
			totals[entry.currency][entry.type] += amount;
			usedCurrencies.add(entry.currency);
		}
	}
	for (const account of snapshot.accounts) totals[account.currency].balance += balances.get(account.id) ?? 0n;
	return { balances, totals: Object.values(totals).filter((total) => usedCurrencies.has(total.currency)), entries: monthly };
}
