import { ItemView, Notice, type WorkspaceLeaf } from 'obsidian';
import { type AnalyticsData, type AnalyticOperation } from '../finance/analytics-data';
import { accountBank, balanceHistory } from '../finance/balance-history';
import { cashFlow, dailyExpenses } from '../finance/cashflow';
import { type Limit } from '../finance/limits';
import { type Currency } from '../finance/money';
import { dayLabel, isMonth, monthEnd, monthLabel, shiftMonth } from '../finance/periods';
import { type Goal } from '../finance/planning';
import { localDate } from '../finance/records';
import { renderCategories } from './category-analytics';
import { chartColors, monetaryPoint, mountChart, type ChartOptions } from './analytics-chart';
import { renderCreditAnalytics } from './credit-analytics';
import { actionButton, monthField, selectField } from './fields';
import { renderPlan } from './plan-analytics';
import { renderTransferAnalytics } from './transfer-analytics';

export const analyticsViewType = 'financial-planning-analytics';

export interface AnalyticsContext {
	analytics(): Promise<AnalyticsData>;
	subscribe(listener: () => void): () => void;
	limits(): Promise<Limit[]>;
	setLimit(limit: Limit): Promise<void>;
	dashboard(): void;
	addSnapshot(accountId?: string): void;
	addGoal(goal?: Goal): void;
	repayCreditCard(accountId: string): void;
}

const tabs = ['Категории', 'Денежный поток', 'Остатки', 'Переводы', 'Кредитки', 'Лимиты и цели'] as const;
type Tab = typeof tabs[number];

export class AnalyticsView extends ItemView {
	private tab: Tab = 'Категории';
	private month = localDate().slice(0, 7);
	private currency: Currency = 'RUB';
	private category: string[] = [];
	private bank = '';
	private account = '';
	private generation = 0;
	private unsubscribe?: () => void;
	private root?: HTMLElement;
	private data?: AnalyticsData;
	private rules: Limit[] = [];
	private limitsError?: string;
	private disposeCharts: Array<() => void> = [];

	constructor(leaf: WorkspaceLeaf, private readonly context: AnalyticsContext) { super(leaf); }

	getViewType(): string { return analyticsViewType; }
	getDisplayText(): string { return 'Аналитика бюджета'; }
	getIcon(): string { return 'chart-no-axes-column-increasing'; }

	protected async onOpen(): Promise<void> {
		this.root = this.contentEl.createDiv({ cls: 'fp-surface fp-analytics' });
		this.root.createDiv({ cls: 'fp-empty', text: 'Загрузка аналитики…' });
		this.unsubscribe = this.context.subscribe(() => { void this.refresh(); });
		await this.refresh();
	}

	protected onClose(): Promise<void> {
		this.generation++;
		this.unsubscribe?.();
		this.clearCharts();
		this.root?.remove();
		this.root = undefined;
		return Promise.resolve();
	}

	private async refresh(): Promise<void> {
		const revision = ++this.generation;
		try {
			const [data, limits] = await Promise.all([this.context.analytics(), this.context.limits().then(
				(rules) => ({ rules, error: undefined }),
				(error: unknown) => ({ rules: [], error: error instanceof Error ? error.message : 'Не удалось прочитать лимиты.' }),
			)]);
			if (revision !== this.generation) return;
			this.data = data;
			this.rules = limits.rules;
			this.limitsError = limits.error;
			this.render();
		} catch (error) {
			if (revision !== this.generation || !this.root) return;
			this.clearCharts();
			this.root.empty();
			this.root.createDiv({ cls: 'fp-empty', text: error instanceof Error ? error.message : 'Не удалось загрузить аналитику.' });
		}
	}

	private render(): void {
		const { root, data } = this;
		if (!root || !data) return;
		this.clearCharts();
		root.empty();
		const header = root.createDiv({ cls: 'fp-header' });
		header.createEl('h1', { cls: 'fp-analytics-title', text: 'Аналитика бюджета' });
		actionButton(header, 'Журнал бюджета', 'wallet', () => this.context.dashboard());
		const tabsRow = root.createDiv({ cls: 'fp-analytics-tabs', attr: { 'aria-label': 'Разделы аналитики' } });
		for (const tab of tabs) {
			const button = tabsRow.createEl('button', {
				text: tab, cls: this.tab === tab ? 'mod-cta' : '',
				attr: { type: 'button', 'aria-pressed': String(this.tab === tab) },
			});
			button.onclick = () => { this.tab = tab; this.render(); };
		}
		const filters = root.createDiv({ cls: 'fp-analytics-filters' });
		const today = localDate();
		const month = monthField(filters, 'Месяц аналитики', this.month);
		month.max = today.slice(0, 7);
		month.onchange = () => {
			if (!isMonth(month.value) || month.value > month.max || !month.checkValidity()) { month.value = this.month; return; }
			this.month = month.value;
			this.category = [];
			this.render();
		};
		if (this.tab !== 'Остатки' && this.tab !== 'Переводы') {
			const currency = selectField(filters, 'Валюта');
			currency.add(new Option('₽ · RUB', 'RUB'));
			currency.add(new Option('$ · USD', 'USD'));
			currency.value = this.currency;
			currency.onchange = () => { this.currency = currency.value === 'USD' ? 'USD' : 'RUB'; this.category = []; this.render(); };
		}
		const body = root.createDiv({ cls: 'fp-analytics-body' });
		switch (this.tab) {
			case 'Категории':
				renderCategories(this.panel(body, 'Расходы по категориям'), data.operations, {
					path: this.category, month: this.month, today, currency: this.currency,
					navigate: (path) => { this.category = path; this.render(); },
					open: (operation) => { void this.openOperation(operation); },
				});
				break;
			case 'Денежный поток':
				this.renderFlow(body, data, today);
				break;
			case 'Остатки':
				this.renderBalances(body, filters, data, today);
				break;
			case 'Переводы':
				renderTransferAnalytics(body, data.operations, this.month, this.panel, this.chart);
				break;
			case 'Кредитки':
				renderCreditAnalytics(body, data, {
					month: this.month, today, currency: this.currency, repay: (accountId) => this.context.repayCreditCard(accountId),
					panel: this.panel, chart: this.chart,
				});
				break;
			case 'Лимиты и цели':
				renderPlan(body, data, {
					month: this.month, today, currency: this.currency, limits: this.rules, limitsError: this.limitsError,
					save: async (limit) => { await this.context.setLimit(limit); await this.refresh(); },
					addGoal: (goal) => this.context.addGoal(goal),
					panel: this.panel, chart: this.chart,
				});
				break;
		}
	}

	private renderFlow(parent: HTMLElement, data: AnalyticsData, today: string): void {
		const points = dailyExpenses(data.operations, this.currency, this.month, today);
		const labels = points.map((point) => dayLabel(point.date));
		const daily = parent.createDiv({ cls: 'fp-flow-grid' });
		const current = this.panel(daily, 'Расходы по дням');
		this.chart(current, { labels, zero: true, series: [{
			name: 'Расходы за день', color: chartColors.outgoing, style: 'bar',
			values: points.map((point) => monetaryPoint(point.daily, this.currency)),
		}] });
		const cumulative = this.panel(daily, 'Накопленные расходы');
		this.chart(cumulative, {
			labels, zero: true,
			series: [
				{ name: 'Выбранный месяц', color: chartColors.accent, values: points.map((point) => monetaryPoint(point.cumulative, this.currency)) },
				{ name: 'Предыдущий месяц к тому же дню', color: chartColors.previous, values: points.map((point) => monetaryPoint(point.previous, this.currency)) },
			],
		});
		const flow = this.panel(parent, 'Денежный поток за 12 месяцев');
		const months = cashFlow(data.operations, this.currency, this.month);
		this.chart(flow, {
			labels: months.map((item) => monthLabel(item.month)), zero: true,
			series: [
				{ name: 'Доходы', style: 'bar', color: chartColors.incoming, values: months.map((item) => monetaryPoint(item.income, this.currency)) },
				{ name: 'Расходы', style: 'bar', color: chartColors.outgoing, values: months.map((item) => monetaryPoint(item.expense, this.currency)) },
				{ name: 'Чистый поток', color: chartColors.accent, values: months.map((item) => monetaryPoint(item.net, this.currency)) },
			],
		});
		const missing = months.filter((item) => item.net === null).map((item) => monthLabel(item.month));
		if (missing.length) flow.createDiv({ cls: 'fp-muted fp-chart-caption', text: `Нет записей · ${missing.join(', ')}` });
		flow.createDiv({ cls: 'fp-muted fp-chart-caption', text: 'Чистый поток равен доходам за вычетом расходов и комиссий.' });
	}

	private renderBalances(parent: HTMLElement, filters: HTMLElement, data: AnalyticsData, today: string): void {
		const bank = selectField(filters, 'Банк');
		bank.add(new Option('Все банки', ''));
		for (const name of [...new Set(data.accounts.map(accountBank))].sort((a, b) => a.localeCompare(b, 'ru'))) bank.add(new Option(name, name));
		bank.value = this.bank;
		bank.onchange = () => { this.bank = bank.value; this.account = ''; this.render(); };
		const account = selectField(filters, 'Счёт');
		account.add(new Option('Все счета', ''));
		const choices = data.accounts.filter((item) => !this.bank || accountBank(item) === this.bank);
		for (const item of choices) account.add(new Option(`${item.name} · ${item.currency}`, item.id));
		account.value = choices.some((item) => item.id === this.account) ? this.account : '';
		account.onchange = () => { this.account = account.value; this.render(); };
		actionButton(filters, 'Добавить снимок', 'camera', () => this.context.addSnapshot(account.value));
		const selected = choices.filter((item) => !account.value || item.id === account.value);
		const end = this.month === today.slice(0, 7) ? today : monthEnd(this.month);
		const points = balanceHistory(data, new Set(selected.map((item) => item.id)), shiftMonth(this.month, -11) + '-01', end);
		for (const currency of ['RUB', 'USD'] as const) {
			const section = this.panel(parent, `Остатки · ${currency}`);
			this.chart(section, {
				labels: points.map((point) => dayLabel(point.date)),
				markers: new Set(points.flatMap((point, index) => point.markers.has(currency) ? [index] : [])),
				series: [{ name: 'Остаток', color: chartColors.accent, values: points.map((point) => monetaryPoint(point.totals[currency], currency)) }],
			});
		}
		parent.createDiv({ cls: 'fp-muted', text: 'Отметки показывают дни снимков. Между снимками остаток рассчитывается по движениям.' });
	}

	private panel = (parent: HTMLElement, title: string): HTMLElement => {
		const panel = parent.createEl('section', { cls: 'fp-analytics-card' });
		panel.createEl('h2', { text: title });
		return panel;
	};

	private chart = (parent: HTMLElement, options: ChartOptions): void => {
		this.disposeCharts.push(mountChart(parent, options));
	};

	private clearCharts(): void {
		for (const dispose of this.disposeCharts) dispose();
		this.disposeCharts = [];
	}

	private async openOperation(operation: AnalyticOperation): Promise<void> {
		try {
			await this.app.workspace.getLeaf('tab').openFile(operation.file);
		} catch (error) {
			new Notice(error instanceof Error ? error.message : 'Не удалось открыть операцию.');
		}
	}
}
