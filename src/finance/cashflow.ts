import { type AnalyticOperation } from './analytics-data';
import { type Currency } from './money';
import { comparisonPeriod, dayDistance, shiftDay, shiftMonth } from './periods';

export interface ExpenseLine {
	operation: AnalyticOperation;
	category: string[];
	amount: bigint;
}

export function categoryPath(category: string): string[] {
	const parts = category.split('/').map((part) => part.trim().replace(/^#/, '').replace(/_/g, ' ')).filter(Boolean);
	return parts.length ? parts : ['Прочее'];
}

export function categoryKey(parts: string[]): string {
	return parts.map((part) => part.normalize('NFC').toLocaleLowerCase('ru')).join('/');
}

export function expenseLines(ops: AnalyticOperation[], currency: Currency): ExpenseLine[] {
	const rows: ExpenseLine[] = [];
	for (const op of ops) {
		if (op.currency !== currency) continue;
		if (op.type === 'expense') rows.push({ operation: op, category: categoryPath(op.category), amount: op.amount });
		if (op.type === 'transfer' && op.fee) rows.push({ operation: op, category: ['Комиссии за переводы'], amount: op.fee });
	}
	return rows;
}

export function totalAmount(lines: ExpenseLine[]): bigint {
	return lines.reduce((total, row) => total + row.amount, 0n);
}

export function dailyExpenses(ops: AnalyticOperation[], currency: Currency, month: string, today: string) {
	const period = comparisonPeriod(month, today);
	const lines = expenseLines(ops, currency);
	const coverage = (start: string) => ops.some((op) =>
		(op.currency === currency || op.credit?.currency === currency) && op.date.startsWith(start.slice(0, 7)));
	const buckets = new Map<string, bigint>();
	for (const {operation, amount} of lines) buckets.set(operation.date, (buckets.get(operation.date) ?? 0n) + amount);
	const current = coverage(period.start);
	const previous = coverage(period.previousStart);
	let cumulative = 0n;
	let prior = 0n;
	return Array.from({ length: dayDistance(period.start, period.end) + 1 }, (_, index) => {
		const date = shiftDay(period.start, index);
		const priorDate = shiftDay(period.previousStart, index);
		const daily = buckets.get(date) ?? 0n;
		cumulative += daily;
		prior += buckets.get(priorDate) ?? 0n;
		return {
			date, priorDate, daily: current ? daily : null, cumulative: current ? cumulative : null,
			previous: previous && priorDate <= period.previousEnd ? prior : null,
		};
	});
}

export function cashFlow(ops: AnalyticOperation[], currency: Currency, endMonth: string, count = 12) {
	const buckets = new Map<string, { income: bigint; expense: bigint }>();
	for (const op of ops) {
		if (op.currency !== currency && op.credit?.currency !== currency) continue;
		const month = op.date.slice(0, 7);
		const bucket = buckets.get(month) ?? { income: 0n, expense: 0n };
		buckets.set(month, bucket);
		if (op.currency !== currency) continue;
		if (op.type === 'income') bucket.income += op.amount;
		if (op.type === 'expense') bucket.expense += op.amount;
		if (op.type === 'transfer') bucket.expense += op.fee ?? 0n;
	}
	return Array.from({ length: count }, (_, index) => {
		const month = shiftMonth(endMonth, index - count + 1);
		const bucket = buckets.get(month);
		return {
			month, income: bucket?.income ?? null, expense: bucket?.expense ?? null,
			net: bucket ? bucket.income - bucket.expense : null,
		};
	});
}
