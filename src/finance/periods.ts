const dayMs = 86_400_000;
const dayName = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const monthName = new Intl.DateTimeFormat('ru-RU', { month: 'short', year: 'numeric', timeZone: 'UTC' });

export function isMonth(value: string): boolean {
	return /^(?!0000)[0-9]{4}-(0[1-9]|1[0-2])$/.test(value);
}

export function shiftDay(day: string, count: number): string {
	return new Date(Date.parse(day + 'T00:00:00Z') + count * dayMs).toISOString().slice(0, 10);
}

export function dayDistance(first: string, last: string): number {
	return Math.round((Date.parse(last) - Date.parse(first)) / dayMs);
}

export function shiftMonth(month: string, count: number): string {
	const date = new Date(month + '-01T00:00:00Z');
	date.setUTCMonth(date.getUTCMonth() + count);
	return date.toISOString().slice(0, 7);
}

export function monthEnd(month: string): string {
	return shiftDay(shiftMonth(month, 1) + '-01', -1);
}

export function comparisonPeriod(month: string, today: string): { start: string; end: string; previousStart: string; previousEnd: string } {
	const start = month + '-01';
	const end = month === today.slice(0, 7) ? today : monthEnd(month);
	const previous = shiftMonth(month, -1);
	const previousStart = previous + '-01';
	const previousEnd = previous + '-' + (end.slice(8) < monthEnd(previous).slice(8) ? end.slice(8) : monthEnd(previous).slice(8));
	return { start, end, previousStart, previousEnd };
}

export function dayLabel(day: string): string {
	return dayName.format(new Date(day));
}

export function monthLabel(month: string): string {
	return monthName.format(new Date(month + '-01'));
}
