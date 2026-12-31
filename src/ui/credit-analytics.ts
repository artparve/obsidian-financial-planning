import { type AnalyticsData } from '../finance/analytics-data';
import { balanceHistory } from '../finance/balance-history';
import { creditActivity, creditPortfolio, type creditPosition } from '../finance/credit';
import { formatMoney, type Currency } from '../finance/money';
import { overview } from '../finance/overview';
import { dayLabel, monthEnd, monthLabel } from '../finance/periods';
import { type CreditAccount } from '../finance/records';
import { chartColors, monetaryPoint, type ChartOptions } from './analytics-chart';
import { actionButton } from './fields';

export function renderCreditMetrics(
	parent: HTMLElement, position: ReturnType<typeof creditPosition>, currency: Currency, showLimit = false,
): void {
	const metrics = parent.createDiv({ cls: 'fp-credit-metrics' });
	const metric = (label: string, amount: bigint) => {
		const item = metrics.createDiv();
		item.createDiv({ cls: 'fp-muted', text: label });
		item.createEl('strong', { text: formatMoney(amount, currency) });
	};
	metric('Текущий долг', position.debt);
	metric('Доступно по лимиту', position.available);
	if (showLimit) metric('Кредитный лимит', position.limit);
	if (position.ownFunds > 0n) metric('Собственные средства', position.ownFunds);
}

export function renderCreditAnalytics(parent: HTMLElement, data: AnalyticsData, options: {
	month: string;
	today: string;
	currency: Currency;
	repay: (accountId: string) => void;
	panel: (parent: HTMLElement, title: string) => HTMLElement;
	chart: (parent: HTMLElement, options: ChartOptions) => void;
}): void {
	const { month, today, currency, repay, panel, chart } = options;
	const accounts = data.accounts.filter((account): account is CreditAccount =>
		account.account_kind === 'credit' && account.currency === currency);
	const summary = panel(parent, 'Лимиты и текущий долг');
	if (!accounts.length) {
		summary.createDiv({ cls: 'fp-empty', text: 'В этой валюте пока нет кредиток.' });
		return;
	}
	const { cards, total } = creditPortfolio(accounts, overview(data, month).balances);
	renderCreditMetrics(summary, total, currency, true);
	const details = panel(parent, 'Кредитки по счетам');
	for (const card of cards) {
		const row = details.createDiv({ cls: 'fp-credit-report-row' });
		const heading = row.createDiv({ cls: 'fp-section-heading' });
		heading.createEl('h3', { text: card.account.name });
		actionButton(heading, 'Погасить', 'arrow-down-left', () => repay(card.account.id));
		renderCreditMetrics(row, card, currency, true);
	}

	const ids = new Set(accounts.map((account) => account.id));
	const end = month === today.slice(0, 7) ? today : monthEnd(month);
	const history = balanceHistory(data, ids, `${month}-01`, end, false, 'debt');
	chart(panel(parent, 'Долг по дням'), {
		labels: history.map(({ date }) => dayLabel(date)), zero: true,
		markers: new Set(history.flatMap((point, index) => point.markers.has(currency) ? [index] : [])),
		series: [{ name: 'Долг', color: chartColors.outgoing, values: history.map((point) => monetaryPoint(point.totals[currency], currency)) }],
	});
	const activity = creditActivity(data.operations, ids, currency, month);
	chart(panel(parent, 'Расходы и погашения за 12 месяцев'), {
		labels: activity.map(({ month: period }) => monthLabel(period)), zero: true,
		series: [
			{ name: 'Расходы по кредиткам', color: chartColors.outgoing, style: 'bar', values: activity.map((item) => monetaryPoint(item.charges, currency)) },
			{ name: 'Погашения', color: chartColors.incoming, style: 'bar', values: activity.map((item) => monetaryPoint(item.repayments, currency)) },
		],
	});
}
