import { type AnalyticOperation } from '../finance/analytics-data';
import { categoryKey, expenseLines, totalAmount, type ExpenseLine } from '../finance/cashflow';
import { formatMoney, type Currency } from '../finance/money';
import { comparisonPeriod, dayLabel } from '../finance/periods';

export interface CategoryOptions {
	path: string[];
	month: string;
	today: string;
	currency: Currency;
	navigate(path: string[]): void;
	open(operation: AnalyticOperation): void;
}

export function renderCategories(parent: HTMLElement, ops: AnalyticOperation[], options: CategoryOptions): void {
	const { start, end, previousStart, previousEnd } = comparisonPeriod(options.month, options.today);
	const lines = expenseLines(ops, options.currency);
	const current = lines.filter(({operation}) => operation.date >= start && operation.date <= end);
	const previous = lines.filter(({operation}) => operation.date >= previousStart && operation.date <= previousEnd);
	const overall = totalAmount(current);
	const previousCovered = ops.some((op) =>
		(op.currency === options.currency || op.credit?.currency === options.currency)
		&& op.date >= previousStart && op.date <= previousEnd);
	const crumb = parent.createDiv({ cls: 'fp-category-path', attr: { 'aria-label': 'Уровни категории' } });
	const path = options.path;
	['Все категории', ...path.filter(Boolean)].forEach((label, index) => {
		const button = crumb.createEl('button', { text: label, attr: { type: 'button' } });
		button.onclick = () => options.navigate(path.slice(0, index));
	});
	if (path[path.length - 1] === '') crumb.createSpan({ text: 'Без подкатегории' });
	const exact = path[path.length - 1] === '';
	const selected = exact ? path.slice(0, -1) : path;
	const selectedKey = categoryKey(selected);
	const matches = (entry: ExpenseLine) => categoryKey(entry.category.slice(0, selected.length)) === selectedKey
		&& (!exact || entry.category.length === selected.length);
	const focused = current.filter(matches);
	const prior = previous.filter(matches);
	const total = totalAmount(focused);
	const meta = parent.createDiv({ cls: 'fp-category-meta' });
	meta.createEl('strong', { text: formatMoney(total, options.currency) });
	meta.createSpan({ cls: 'fp-muted', text: `${share(total, overall)} от расходов за период` });
	meta.createSpan({ cls: 'fp-muted', text: delta(total, totalAmount(prior), previousCovered) });
	if (!focused.length && !prior.length) {
		parent.createDiv({ cls: 'fp-empty', text: 'За выбранный период расходов нет.' });
		return;
	}

	const groups = new Map<string, { label: string; current: bigint; previous: bigint }>();
	const collect = (entries: ExpenseLine[], target: 'current' | 'previous') => {
		for (const entry of entries) {
			const label = entry.category[selected.length] ?? '';
			const key = categoryKey([label]);
			const group = groups.get(key) ?? { label, current: 0n, previous: 0n };
			group[target] += entry.amount;
			groups.set(key, group);
		}
	};
	if (!exact) {
		collect(focused, 'current');
		collect(prior, 'previous');
	}
	if (exact || (groups.size === 1 && groups.has(''))) {
		const list = parent.createDiv({ cls: 'fp-category-operations' });
		for (const entry of [...focused].reverse()) {
			const { operation } = entry;
			const title = operation.note || (operation.type === 'transfer' ? 'Комиссия за перевод' : entry.category.join(' / '));
			const button = list.createEl('button', { cls: 'fp-category-operation', attr: { type: 'button' } });
			button.createSpan({ text: dayLabel(operation.date), cls: 'fp-muted' });
			button.createSpan({ text: title });
			button.createEl('strong', { text: formatMoney(entry.amount, options.currency) });
			button.onclick = () => options.open(operation);
		}
		if (!focused.length) list.createDiv({ cls: 'fp-empty', text: 'В этом периоде операций нет.' });
		return;
	}

	const graph = parent.createDiv({ cls: 'fp-category-graph' });
	const sorted = [...groups.values()].sort((a, b) => a.current === b.current
		? a.label.localeCompare(b.label, 'ru') : a.current > b.current ? -1 : 1);
	for (const group of sorted) {
		const button = graph.createEl('button', { cls: 'fp-category-row', attr: { type: 'button' } });
		const category = button.createDiv({ cls: 'fp-category-name' });
		category.createEl('strong', { text: group.label || 'Без подкатегории' });
		const meter = category.createDiv({ cls: 'fp-meter', attr: { 'aria-hidden': 'true' } });
		meter.createDiv().style.width = `${total ? Number(group.current * 1000n / total) / 10 : 0}%`;
		button.createEl('strong', { text: formatMoney(group.current, options.currency) });
		button.createSpan({ text: share(group.current, overall), cls: 'fp-muted' });
		button.createSpan({ text: delta(group.current, group.previous, previousCovered), cls: 'fp-muted' });
		button.onclick = () => options.navigate([...selected, group.label]);
	}
}

function share(value: bigint, base: bigint): string {
	return new Intl.NumberFormat('ru-RU', { style: 'percent', maximumFractionDigits: 1 })
		.format(base ? Number(value * 10000n / base) / 10000 : 0);
}

function delta(value: bigint, previous: bigint, covered: boolean): string {
	if (!covered) return 'Нет данных за прошлый период';
	if (!previous) return value ? 'В прошлом периоде · 0' : 'Без изменений';
	const change = Number((value - previous) * 1000n / previous) / 10;
	const sign = change > 0 ? '+' : '';
	return `${sign}${change.toLocaleString('ru-RU')}% к прошлому периоду`;
}
