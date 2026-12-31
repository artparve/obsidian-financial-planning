import { type AnalyticsData } from '../finance/analytics-data';
import { balanceHistory, goalForecast } from '../finance/balance-history';
import { categoryKey, categoryPath, expenseLines, totalAmount } from '../finance/cashflow';
import { type Limit } from '../finance/limits';
import { formatMoney, parseMinorUnits, type Currency } from '../finance/money';
import { comparisonPeriod, dayLabel, monthEnd, shiftDay } from '../finance/periods';
import { type Goal } from '../finance/planning';
import { chartColors, monetaryPoint, type ChartOptions } from './analytics-chart';
import { actionButton, inputField } from './fields';

interface PlanOptions {
	month: string;
	today: string;
	currency: Currency;
	limits: Limit[];
	limitsError?: string;
	save: (limit: Limit) => Promise<void>;
	addGoal: (goal?: Goal) => void;
	panel: (parent: HTMLElement, title: string) => HTMLElement;
	chart: (parent: HTMLElement, options: ChartOptions) => void;
}

export function renderPlan(parent: HTMLElement, data: AnalyticsData, options: PlanOptions): void {
	const { panel, currency, month, today } = options;
	const budget = panel(parent, 'Лимиты по категориям');
	const period = comparisonPeriod(month, today);
	const lines = expenseLines(data.operations, currency).filter(({operation}) =>
		operation.date >= period.start && operation.date <= period.end);
	const limits = options.limits.filter((limit) => limit.currency === currency);
	for (const limit of limits) {
		const key = categoryKey(categoryPath(limit.category));
		const spent = totalAmount(lines.filter((line) => {
			const expense = categoryKey(line.category);
			return expense === key || expense.startsWith(key + '/');
		}));
		const amount = BigInt(limit.amount);
		const remaining = amount - spent;
		const row = budget.createDiv({ cls: 'fp-limit-row' });
		row.createEl('strong', { text: categoryPath(limit.category).join(' / ') });
		row.createSpan({ text: `Потрачено ${formatMoney(spent, currency)} из ${formatMoney(amount, currency)}` });
		row.createEl('strong', {
			cls: remaining < 0n ? 'fp-limit-over' : 'fp-muted',
			text: remaining < 0n ? `Превышение ${formatMoney(-remaining, currency)}` : `Осталось ${formatMoney(remaining, currency)}`,
		});
		const meter = row.createDiv({ cls: `fp-meter${remaining < 0n ? ' fp-limit-over-meter' : ''}`, attr: { 'aria-hidden': 'true' } });
		meter.createDiv().style.width = `${spent >= amount ? 100 : Number(spent * 100n / amount)}%`;
	}
	if (!limits.length) budget.createDiv({ cls: 'fp-empty', text: options.limitsError ?? 'Лимиты в этой валюте пока не заданы.' });
	const form = budget.createEl('form', { cls: 'fp-limit-form' });
	const category = inputField(form, 'Категория лимита', '', 'text', 'Например, Продукты');
	const amount = inputField(form, 'Лимит на месяц', '', 'text', '0,00');
	amount.inputMode = 'decimal';
	const save = form.createEl('button', { cls: 'mod-cta', text: 'Сохранить лимит', attr: { type: 'submit' } });
	const status = budget.createDiv({ cls: 'fp-form-error', attr: { role: 'status' } });
	form.onsubmit = (event) => {
		event.preventDefault();
		const name = category.value.trim();
		const value = parseMinorUnits(amount.value);
		if (!name || value === null || value < 0) {
			status.setText('Укажите категорию и сумму от нуля. Ноль удаляет лимит категории.');
			return;
		}
		save.disabled = true;
		status.setText('');
		void options.save({ category: name, currency, amount: value }).catch((error: unknown) => {
			status.setText(error instanceof Error ? error.message : 'Не удалось сохранить лимит.');
		}).finally(() => { save.disabled = false; });
	};
	budget.createDiv({ cls: 'fp-muted', text: 'Лимит повторяется каждый месяц. Чтобы изменить его, введите ту же категорию. Чтобы удалить, укажите ноль.' });

	const goals = panel(parent, 'Цели накопления');
	const toolbar = goals.createDiv({ cls: 'fp-toolbar' });
	actionButton(toolbar, 'Добавить цель', 'plus', () => options.addGoal());
	if (!data.goals.length) {
		goals.createDiv({ cls: 'fp-empty', text: 'Создайте цель и выберите счета, по которым считать накопления.' });
		return;
	}
	const end = month === today.slice(0, 7) ? today : monthEnd(month);
	for (const goal of data.goals) {
		const block = goals.createDiv({ cls: 'fp-goal' });
		const heading = block.createDiv({ cls: 'fp-section-heading' });
		heading.createEl('h3', { text: goal.name });
		actionButton(heading, 'Редактировать цель', 'pencil', () => options.addGoal(goal), { iconOnly: true });
		const accounts = new Set(goal.accounts);
		const valid = data.accounts.filter((account) => accounts.has(account.id) && account.currency === goal.currency);
		if (valid.length !== accounts.size) {
			block.createDiv({ cls: 'fp-empty', text: 'Для расчёта нужны остатки всех счетов цели в одной валюте.' });
			continue;
		}
		const points = balanceHistory(data, accounts, shiftDay(end, -179), end, true);
		const current = points[points.length - 1]?.totals[goal.currency];
		if (current === null || current === undefined) {
			block.createDiv({ cls: 'fp-empty', text: 'К выбранной дате пока нет снимков по всем счетам цели.' });
			continue;
		}
		const forecast = goalForecast(goal, points);
		const progress = block.createDiv({ cls: 'fp-category-meta' });
		progress.createEl('strong', { text: `${formatMoney(current, goal.currency)} из ${formatMoney(goal.amount, goal.currency)}` });
		progress.createSpan({ text: current >= BigInt(goal.amount) ? 'Цель достигнута' : forecast
			? `Прогноз · ${forecast.split('-').reverse().join('.')}` : 'Для прогноза нужен положительный темп и минимум 14 дней истории' });
		if (goal.deadline) progress.createSpan({ cls: 'fp-muted', text: `Плановый срок · ${goal.deadline.split('-').reverse().join('.')}` });
		options.chart(block, {
			labels: points.map((point) => dayLabel(point.date)),
			markers: new Set(points.flatMap((point, index) => point.markers.size ? [index] : [])),
			series: [
				{ name: 'Факт', color: chartColors.accent, values: points.map((point) => monetaryPoint(point.totals[goal.currency], goal.currency)) },
				{ name: 'Целевая сумма', color: chartColors.previous, values: points.map(() => monetaryPoint(BigInt(goal.amount), goal.currency)) },
			],
		});
		block.createDiv({ cls: 'fp-muted fp-chart-caption', text: 'Прогноз использует среднее изменение за доступный период до 90 дней.' });
	}
}
