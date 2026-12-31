import { type AnalyticOperation } from './analytics-data';
import { type Currency } from './money';
import { shiftMonth } from './periods';
import { type Account, type CreditAccount } from './records';

export function canTransfer(from: Account, to: Account): boolean {
	return from.id !== to.id && from.account_kind === 'regular'
		&& (from.currency === 'RUB' || (to.account_kind === 'credit' && to.currency === from.currency));
}

export function creditDebt(balance: bigint): bigint {
	return balance < 0n ? -balance : 0n;
}

export function creditPosition(account: CreditAccount, balance: bigint) {
	const limit = BigInt(account.credit_limit_minor);
	const debt = creditDebt(balance);
	return { limit, debt, available: limit > debt ? limit - debt : 0n, ownFunds: balance > 0n ? balance : 0n };
}

export function creditPortfolio(accounts: CreditAccount[], balances: ReadonlyMap<string, bigint>) {
	const cards = accounts.map((account) => ({ account, ...creditPosition(account, balances.get(account.id) ?? BigInt(account.opening_balance_minor)) }));
	const total = cards.reduce((sum, card) => ({
		limit: sum.limit + card.limit, debt: sum.debt + card.debt,
		available: sum.available + card.available, ownFunds: sum.ownFunds + card.ownFunds,
	}), { limit: 0n, debt: 0n, available: 0n, ownFunds: 0n });
	return { cards, total };
}

export function creditActivity(ops: AnalyticOperation[], ids: ReadonlySet<string>, currency: Currency, endMonth: string, count = 12) {
	const months = new Map(Array.from({ length: count }, (_, index) => [
		shiftMonth(endMonth, index - count + 1), { charges: 0n, repayments: 0n, recorded: false },
	]));
	for (const op of ops) {
		const month = months.get(op.date.slice(0, 7));
		if (!month) continue;
		if (op.type === 'expense' && op.currency === currency && ids.has(op.account)) {
			month.charges += op.amount;
			month.recorded = true;
		}
		if (op.type === 'transfer' && op.credit?.currency === currency && ids.has(op.credit.account)) {
			month.repayments += op.credit.amount;
			month.recorded = true;
		}
	}
	return [...months].map(([month, { charges, repayments, recorded }]) => ({
		month, charges: recorded ? charges : null, repayments: recorded ? repayments : null,
	}));
}
