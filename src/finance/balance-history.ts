import { type AnalyticsData } from './analytics-data';
import { creditDebt } from './credit';
import { type Currency } from './money';
import { dayDistance, shiftDay } from './periods';
import { type Goal } from './planning';

export interface BalancePoint {
	date: string;
	totals: Record<Currency, bigint | null>;
	markers: Set<Currency>;
}

export function accountBank(account: AnalyticsData['accounts'][number]): string {
	return account.bank?.trim().toLocaleLowerCase('ru') || 'Без банка';
}

export function balanceHistory(
	data: AnalyticsData, ids: Set<string>, start: string, end: string, requireAll = false, metric: 'balance' | 'debt' = 'balance',
): BalancePoint[] {
	const selected = data.accounts.filter((account) => ids.has(account.id));
	const accounts = new Map(selected.map((account) => [account.id, account]));
	const opening = new Map<string, Map<string, bigint>>();
	const reset = new Map<string, Map<string, bigint>>();
	const firstSnapshot = new Map<string, string>();
	const movements = new Map<string, Map<string, bigint>>();
	const put = (series: Map<string, Map<string, bigint>>, date: string, id: string, amount: bigint) => {
		const bucket = series.get(date) ?? new Map<string, bigint>();
		bucket.set(id, (bucket.get(id) ?? 0n) + amount);
		series.set(date, bucket);
	};

	for (const snapshot of data.snapshots) {
		if (accounts.get(snapshot.accountId)?.currency !== snapshot.currency || snapshot.date > end) continue;
		const day = reset.get(snapshot.date) ?? new Map<string, bigint>();
		day.set(snapshot.accountId, BigInt(snapshot.amount));
		reset.set(snapshot.date, day);
		const first = firstSnapshot.get(snapshot.accountId);
		if (!first || snapshot.date < first) firstSnapshot.set(snapshot.accountId, snapshot.date);
	}
	const localDates = new Map<string, string>();
	const movement = (accountId: string | undefined, currency: Currency, date: string, amount: bigint) => {
		const account = accountId ? accounts.get(accountId) : undefined;
		if (!account || currency !== account.currency || date > end) return;
		put(movements, date, account.id, amount);
		if (!localDates.has(account.id)) localDates.set(account.id, date);
	};
	for (const op of data.operations) {
		if (op.type === 'transfer') {
			movement(op.account, op.currency, op.date, -op.amount - (op.fee ?? 0n));
			if (op.credit) movement(op.credit.account, op.credit.currency, op.date, op.credit.amount);
		} else {
			movement(op.account, op.currency, op.date, op.type === 'expense' ? -op.amount : op.amount);
		}
	}
	for (const account of selected) {
		const created = new Date(account.file.stat.ctime).toLocaleDateString('sv-SE');
		const first = localDates.get(account.id);
		const date = first && first < created ? first : created;
		const measured = firstSnapshot.get(account.id);
		if (date <= end && (!measured || date < measured)) put(opening, date, account.id, BigInt(account.opening_balance_minor));
	}

	const state = new Map<string, bigint>();
	const apply = (date: string): Set<Currency> => {
		const markers = new Set<Currency>();
		for (const [id, balance] of opening.get(date) ?? []) {
			state.set(id, balance);
		}
		for (const [id, balance] of reset.get(date) ?? []) {
			state.set(id, balance);
			const account = accounts.get(id);
			if (account) markers.add(account.currency);
		}
		for (const [id, amount] of movements.get(date) ?? []) {
			const previous = state.get(id);
			if (previous !== undefined) state.set(id, previous + amount);
		}
		return markers;
	};

	const eventDates = new Set([...opening.keys(), ...reset.keys(), ...movements.keys()]);
	for (const date of [...eventDates].sort()) if (date < start) apply(date);
	const result: BalancePoint[] = [];
	for (let date = start; date <= end; date = shiftDay(date, 1)) {
		const markers = apply(date);
		const totals: BalancePoint['totals'] = { RUB: null, USD: null };
		if (!requireAll || state.size === selected.length) {
			for (const [id, balance] of state) {
				const currency = accounts.get(id)?.currency;
				if (currency) totals[currency] = (totals[currency] ?? 0n) + (metric === 'debt' ? creditDebt(balance) : balance);
			}
		}
		result.push({ date, totals, markers });
	}
	return result;
}

export function goalForecast(goal: Goal, points: BalancePoint[]): string | null {
	const latest = points[points.length - 1];
	const current = latest?.totals[goal.currency];
	if (!latest || current === null || current === undefined) return null;
	if (current >= BigInt(goal.amount)) return latest.date;
	const start = points.find((point) => point.totals[goal.currency] !== null && dayDistance(point.date, latest.date) <= 90);
	const starting = start?.totals[goal.currency];
	if (!start || starting === null || starting === undefined) return null;
	const elapsed = dayDistance(start.date, latest.date);
	const gain = current - starting;
	if (elapsed < 14 || gain <= 0n) return null;
	const days = ((BigInt(goal.amount) - current) * BigInt(elapsed) + gain - 1n) / gain;
	if (days > 36525n) return null;
	return shiftDay(latest.date, Number(days));
}
