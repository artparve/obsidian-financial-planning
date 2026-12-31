export type Currency = 'RUB' | 'USD';

export const currencySymbols: Record<Currency, string> = { RUB: '₽', USD: '$' };

const integerFormat = new Intl.NumberFormat('ru-RU');

export function isCurrency(value: unknown): value is Currency {
	return value === 'RUB' || value === 'USD';
}

export function parseMinorUnits(input: string): number | null {
	const amount = /^(-?)([0-9]+|[0-9]{1,3}(?:[ \u00a0\u202f][0-9]{3})+)(?:[,.]([0-9]{1,2}))?$/.exec(input.trim());
	if (!amount) return null;

	const [, sign, whole = '', fraction = ''] = amount;
	const minorUnits = Number(`${sign}${whole.replace(/\s/g, '')}${fraction.padEnd(2, '0')}`);
	return Number.isSafeInteger(minorUnits) ? minorUnits : null;
}

export function formatMoney(minor: number | bigint, currency: Currency): string {
	const amount = BigInt(minor);
	const absolute = amount < 0n ? -amount : amount;
	const fraction = absolute % 100n;
	const decimal = fraction === 0n ? '' : `,${String(fraction).padStart(2, '0')}`;
	return `${amount < 0n ? '−' : ''}${integerFormat.format(absolute / 100n)}${decimal}\u00a0${currencySymbols[currency]}`;
}

export function moneyInput(minor: number): string {
	const digits = String(Math.abs(minor)).padStart(3, '0');
	return `${minor < 0 ? '-' : ''}${digits.slice(0, -2)},${digits.slice(-2)}`;
}

export function formatRate(outgoing: number, incoming: number): string {
	const rate = outgoing / incoming;
	return `${rate.toLocaleString('ru-RU', { maximumSignificantDigits: 8 })} ₽/$`;
}
