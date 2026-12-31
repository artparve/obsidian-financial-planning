import assert from 'node:assert/strict';
import { test } from 'node:test';
import { goalForecast } from '../src/finance/balance-history';
import { formatMoney, formatRate, parseMinorUnits } from '../src/finance/money';
import { comparisonPeriod } from '../src/finance/periods';
import { isEntryDate } from '../src/finance/records';
import { normalizeFolder, requireDataFolder } from '../src/finance/storage-path';

void test('money accepts both decimal separators and rejects malformed or unsafe amounts', () => {
	assert.equal(parseMinorUnits('9\u202f500,25'), 950025);
	assert.equal(parseMinorUnits('-0.9'), -90);
	assert.equal(parseMinorUnits('90071992547409.91'), Number.MAX_SAFE_INTEGER);
	for (const value of ['1,001', '5e3', '95 00', '12 ₽', '90071992547409.92']) {
		assert.equal(parseMinorUnits(value), null, value);
	}
	assert.equal(formatMoney(-12550n, 'RUB'), '−125,50\u00a0₽');
	assert.equal(formatRate(950000, 10000), '95 ₽/$');
});

void test('transaction dates are strict Gregorian calendar dates', () => {
	for (const date of ['0000-02-29', '1900-02-28', '2000-02-29', '2024-02-29', '9999-12-31']) {
		assert.ok(isEntryDate(date), date);
	}
	for (const date of ['1900-02-29', '2024-04-31', '2024-00-01', '2024-01-00', '2024-2-29', '2024-02-29\n', null]) {
		assert.equal(isEntryDate(date), false, String(date));
	}
});

void test('month comparisons stop at the current day or the previous short month', () => {
	assert.deepEqual(comparisonPeriod('2024-03', '2024-03-30'), {
		start: '2024-03-01', end: '2024-03-30', previousStart: '2024-02-01', previousEnd: '2024-02-29',
	});
	assert.deepEqual(comparisonPeriod('2025-01', '2025-01-12'), {
		start: '2025-01-01', end: '2025-01-12', previousStart: '2024-12-01', previousEnd: '2024-12-12',
	});
});

void test('data folder paths must stay inside the vault', () => {
	assert.equal(requireDataFolder('  Бюджет\\Журнал  '), 'Бюджет/Журнал');
	assert.equal(normalizeFolder(''), '');
	assert.equal(normalizeFolder(null), null);
	for (const path of ['', '/', '/tmp/budget', 'C:\\Budget', '\\server\\Budget', '..', 'Budget/../Other', '.hidden/Budget', 'Budget:2024']) {
		assert.throws(() => requireDataFolder(path), /Укажите путь к папке/, path);
	}
});

void test('goal forecasts use recent positive progress with enough history', () => {
	const goal = { id: 'travel', name: 'Поездка', accounts: ['card'], amount: 240_000, currency: 'RUB' as const, deadline: null };
	const start = { date: '2024-03-01', totals: { RUB: 100_000n, USD: null }, markers: new Set<'RUB' | 'USD'>() };
	const current = { ...start, date: '2024-03-21', totals: { RUB: 180_000n, USD: null } };
	assert.equal(goalForecast(goal, [start, current]), '2024-04-05');
	assert.equal(goalForecast(goal, [start, { ...current, date: '2024-03-10' }]), null);
	assert.equal(goalForecast(goal, [start, { ...current, totals: start.totals }]), null);
});
