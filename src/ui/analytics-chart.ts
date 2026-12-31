import { formatMoney, type Currency } from '../finance/money';

export interface Point {
	value: number;
	text: string;
}

export interface ChartSeries {
	name: string;
	color: string;
	values: Array<Point | null>;
	style?: 'bar' | 'line';
}

export interface ChartOptions {
	labels: string[];
	series: ChartSeries[];
	markers?: Set<number>;
	rate?: boolean;
	zero?: boolean;
}

export function monetaryPoint(amount: bigint | null, currency: Currency): Point | null {
	return amount === null ? null : { value: Number(amount) / 100, text: formatMoney(amount, currency) };
}

const shortNumber = new Intl.NumberFormat('ru-RU', { notation: 'compact', maximumFractionDigits: 1 });
const colors = { incoming: 'var(--color-green)', outgoing: 'var(--color-red)', accent: 'var(--interactive-accent)', previous: 'var(--color-blue)' };

export { colors as chartColors };

export function mountChart(parent: HTMLElement, options: ChartOptions): () => void {
	const all = options.series.flatMap((series) => series.values.flatMap((point) => point ? [point.value] : []));
	if (!all.length) {
		parent.createDiv({ cls: 'fp-empty', text: 'За этот период данных нет.' });
		return () => {};
	}
	const legend = parent.createDiv({ cls: 'fp-chart-legend' });
	for (const series of options.series) {
		const item = legend.createSpan();
		item.createSpan({ cls: 'fp-chart-dot' }).style.backgroundColor = series.color;
		item.createSpan({ text: series.name });
	}
	if (options.markers?.size) {
		const marker = legend.createSpan();
		marker.createSpan({ cls: 'fp-chart-dot fp-chart-ring' });
		marker.createSpan({ text: 'Снимок' });
	}
	const plot = parent.createDiv({ cls: 'fp-plot' });
	const canvas = plot.createEl('canvas', { attr: { 'aria-hidden': 'true' } });
	const tooltip = plot.createDiv({ cls: 'fp-chart-tooltip' });
	tooltip.hidden = true;
	const detail = parent.createEl('details', { cls: 'fp-chart-data' });
	detail.createEl('summary', { text: 'Данные графика' });
	detail.ontoggle = () => {
		if (!detail.open || detail.querySelector('table')) return;
		const table = detail.createEl('table', { cls: 'fp-data-table' });
		const header = table.createTHead().insertRow();
		header.createEl('th', { text: 'Период', attr: { scope: 'col' } });
		for (const series of options.series) header.createEl('th', { text: series.name, attr: { scope: 'col' } });
		const body = table.createTBody();
		options.labels.forEach((label, index) => {
			const row = body.insertRow();
			row.createEl('th', { text: label, attr: { scope: 'row' } });
			for (const series of options.series) row.insertCell().setText(series.values[index]?.text ?? 'Нет данных');
		});
	};

	const win = parent.ownerDocument.defaultView;
	let highlighted = -1;
	let geometry = { left: 47, width: 1, step: 1 };
	const draw = () => {
		const width = plot.clientWidth;
		const height = plot.clientHeight;
		if (!width || !height) return;
		const scale = win?.devicePixelRatio ?? 1;
		canvas.width = Math.round(width * scale);
		canvas.height = Math.round(height * scale);
		const ctx = canvas.getContext('2d');
		if (!ctx) return;
		ctx.scale(scale, scale);
		const style = win?.getComputedStyle(parent);
		const color = (value: string) => value.startsWith('var(')
			? style?.getPropertyValue(value.slice(4, -1)).trim() || '#8b5cf6' : value;
		const min = all.reduce((lowest, value) => Math.min(lowest, value), options.zero ? 0 : Infinity);
		const max = all.reduce((highest, value) => Math.max(highest, value), options.zero ? 0 : -Infinity);
		const padding = Math.max((max - min) * .075, max === min ? Math.abs(max) * .04 : 0, options.rate ? .01 : 0.1);
		const lower = options.zero && min === 0 ? 0 : min - padding;
		const upper = max + padding;
		const interval = tickInterval((upper - lower) / 4);
		const low = Math.floor(lower / interval) * interval;
		const high = Math.ceil(upper / interval) * interval;
		const left = 47;
		const top = 14;
		const bottom = height - 31;
		const innerWidth = Math.max(1, width - left - 12);
		const step = innerWidth / Math.max(1, options.labels.length);
		geometry = { left, width: innerWidth, step };
		const x = (index: number) => left + (index + .5) * step;
		const y = (value: number) => bottom - (value - low) / (high - low) * (bottom - top);
		const line = (x1: number, y1: number, x2: number, y2: number) => {
			ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
		};

		ctx.font = '11px system-ui, sans-serif';
		ctx.textAlign = 'right';
		ctx.textBaseline = 'middle';
		ctx.strokeStyle = color('var(--background-modifier-border)');
		ctx.fillStyle = color('var(--text-muted)');
		const intervals = Math.round((high - low) / interval);
		for (let index = 0; index <= intervals; index++) {
			const value = low + interval * index;
			const level = y(value);
			line(left, level, width - 12, level);
			ctx.fillText(shortNumber.format(value), left - 6, level, 42);
		}
		if (low < 0 && high > 0) line(left, y(0), width - 12, y(0));

		const labelsEvery = Math.max(1, Math.ceil(options.labels.length / Math.max(2, Math.floor(innerWidth / 76))));
		ctx.textAlign = 'center';
		options.labels.forEach((label, index) => {
			if (index % labelsEvery === 0) ctx.fillText(label, x(index), height - 13, Math.max(28, step * labelsEvery - 5));
		});

		for (const index of options.markers ?? []) {
			ctx.strokeStyle = color('var(--text-muted)');
			ctx.setLineDash([3, 4]);
			line(x(index), top, x(index), bottom);
			ctx.setLineDash([]);
		}

		const bars = options.series.filter((series) => series.style === 'bar');
		bars.forEach((series, position) => {
			ctx.fillStyle = color(series.color);
			ctx.globalAlpha = .78;
			const barWidth = Math.min(20, step * .7 / bars.length);
			series.values.forEach((point, index) => {
				if (!point?.value) return;
				const zero = y(Math.min(high, Math.max(low, 0)));
				const level = y(point.value);
				ctx.fillRect(x(index) + (position - bars.length / 2) * barWidth, Math.min(zero, level),
					Math.max(1, barWidth - 1), Math.max(1, Math.abs(zero - level)));
			});
			ctx.globalAlpha = 1;
		});
		for (const series of options.series.filter((item) => item.style !== 'bar')) {
			ctx.strokeStyle = color(series.color);
			ctx.fillStyle = ctx.strokeStyle;
			ctx.lineWidth = 2;
			let active = false;
			ctx.beginPath();
			series.values.forEach((point, index) => {
				if (!point) { active = false; return; }
				if (active) ctx.lineTo(x(index), y(point.value));
				else ctx.moveTo(x(index), y(point.value));
				active = true;
			});
			ctx.stroke();
			series.values.forEach((point, index) => {
				if (!point || (options.labels.length > 30 && !options.markers?.has(index) && index !== highlighted)) return;
				ctx.beginPath(); ctx.arc(x(index), y(point.value), 2.8, 0, 2 * Math.PI); ctx.fill();
			});
			ctx.lineWidth = 1;
		}
		if (highlighted >= 0) {
			ctx.strokeStyle = color('var(--text-muted)');
			ctx.setLineDash([2, 4]);
			line(x(highlighted), top, x(highlighted), bottom);
			ctx.setLineDash([]);
		}
	};
	const Resize = win?.ResizeObserver ?? ResizeObserver;
	const resize = new Resize(draw);
	resize.observe(plot);
	canvas.onpointermove = (event) => {
		const offset = event.clientX - canvas.getBoundingClientRect().left;
		if (offset < geometry.left || offset > geometry.left + geometry.width) return;
		highlighted = Math.min(options.labels.length - 1, Math.floor((offset - geometry.left) / geometry.step));
		tooltip.empty();
		tooltip.createEl('strong', { text: options.labels[highlighted] });
		for (const series of options.series) {
			const point = series.values[highlighted];
			tooltip.createDiv({ text: `${series.name} · ${point?.text ?? 'нет данных'}` });
		}
		if (options.markers?.has(highlighted)) tooltip.createDiv({ text: 'Снимок остатка' });
		tooltip.hidden = false;
		tooltip.style.left = `${Math.max(4, Math.min(offset + 12, plot.clientWidth - tooltip.offsetWidth - 4))}px`;
		draw();
	};
	canvas.onpointerleave = () => { tooltip.hidden = true; highlighted = -1; draw(); };
	return () => resize.disconnect();
}

function tickInterval(value: number): number {
	const magnitude = 10 ** Math.floor(Math.log10(value));
	const unit = value / magnitude;
	const step = [1, 2, 2.5, 5, 10].find((item) => item >= unit) ?? 10;
	return magnitude * step;
}
