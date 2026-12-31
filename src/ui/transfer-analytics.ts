import { type AnalyticOperation } from '../finance/analytics-data';
import { formatMoney, type Currency } from '../finance/money';
import { dayLabel, monthLabel, shiftMonth } from '../finance/periods';
import { type ChartOptions, type Point, chartColors, monetaryPoint } from './analytics-chart';

export function renderTransferAnalytics(
	parent: HTMLElement, ops: AnalyticOperation[], month: string,
	panel: (parent: HTMLElement, title: string) => HTMLElement,
	chart: (parent: HTMLElement, options: ChartOptions) => void,
): void {
	const transfers = ops.filter((op) => op.type === 'transfer' && op.date.slice(0, 7) <= month);
	const months = Array.from({ length: 12 }, (_, index) => shiftMonth(month, index - 11));
	const totals: Record<Currency, Map<string, bigint>> = { RUB: new Map(), USD: new Map() };
	for (const transfer of transfers) {
		if (transfer.fee === undefined) continue;
		const key = transfer.date.slice(0, 7);
		const currencyTotals = totals[transfer.currency];
		currencyTotals.set(key, (currencyTotals.get(key) ?? 0n) + transfer.fee);
	}
	for (const currency of ['RUB', 'USD'] as const) {
		if (currency === 'USD' && !months.some((key) => totals.USD.has(key))) continue;
		chart(panel(parent, `Комиссии по месяцам · ${currency}`), {
			labels: months.map(monthLabel), zero: true,
			series: [{ name: 'Комиссии', color: chartColors.outgoing, style: 'bar',
				values: months.map((key) => monetaryPoint(totals[currency].get(key) ?? null, currency)) }],
		});
	}

	const conversion = panel(parent, 'Стоимость обмена по сервисам');
	const converted = transfers.filter((op) => op.currency === 'RUB' && op.credit?.currency === 'USD' && op.fee !== undefined
		&& op.date.slice(0, 7) >= (months[0] ?? month));
	const byService = new Map<string, { label: string; outgoing: bigint; incoming: bigint; count: number }>();
	for (const op of converted) {
		if (!op.credit) continue;
		const label = op.service || 'Сервис не указан';
		const key = label.toLocaleLowerCase('ru');
		const stats = byService.get(key) ?? { label, outgoing: 0n, incoming: 0n, count: 0 };
		stats.outgoing += op.amount + (op.fee ?? 0n);
		stats.incoming += op.credit.amount;
		stats.count++;
		byService.set(key, stats);
	}
	const services = [...byService.values()].sort((a, b) => Number(a.outgoing) / Number(a.incoming) - Number(b.outgoing) / Number(b.incoming));
	if (!services.length) conversion.createDiv({ cls: 'fp-empty', text: 'Добавьте валютный перевод, чтобы увидеть стоимость обмена.' });
	else chart(conversion, {
		labels: services.map((service) => service.label), zero: true, rate: true,
		series: [{ name: 'Средняя стоимость с комиссией', style: 'bar', color: chartColors.accent,
			values: services.map((service) => rate(service.outgoing, service.incoming)) }],
	});
	for (const service of services) {
		const row = conversion.createDiv({ cls: 'fp-report-row' });
		row.createEl('strong', { text: service.label });
		row.createSpan({ cls: 'fp-muted', text: `Переводы · ${service.count} · получено ${formatMoney(service.incoming, 'USD')}` });
		row.createEl('strong', { text: rate(service.outgoing, service.incoming)?.text ?? '—' });
	}
	if (byService.size) conversion.createDiv({ cls: 'fp-muted fp-chart-caption', text: 'Полное списание с комиссией, делённое на полученную сумму.' });

	const rates = panel(parent, 'Фактические курсы');
	chart(rates, {
		labels: converted.map(({date, service}) => `${dayLabel(date)}${service ? ' · ' + service : ''}`), rate: true,
		series: [
			{ name: 'Курс обмена', color: chartColors.accent, values: converted.map((op) => rate(op.amount, op.credit?.amount)) },
			{ name: 'Курс с комиссией', color: chartColors.outgoing, values: converted.map((op) => rate(op.amount + (op.fee ?? 0n), op.credit?.amount)) },
		],
	});
}

function rate(amount: bigint, credit: bigint | undefined): Point | null {
	if (!credit) return null;
	const value = Number(amount) / Number(credit);
	return { value, text: `${value.toLocaleString('ru-RU', {maximumSignificantDigits: 8})} ₽/$` };
}
