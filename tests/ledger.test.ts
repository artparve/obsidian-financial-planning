import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type App } from 'obsidian';
import { collectAnalytics } from '../src/finance/analytics-data';
import { balanceHistory } from '../src/finance/balance-history';
import { cashFlow, dailyExpenses, expenseLines } from '../src/finance/cashflow';
import { Ledger } from '../src/finance/ledger';
import { overview } from '../src/finance/overview';
import { MemoryVault } from './support/obsidian';

function setup(root = 'Бюджет/Журнал') {
	const vault = new MemoryVault();
	return { vault, ledger: new Ledger({ vault } as unknown as App, () => root) };
}

void test('first writes create the selected folders and preserve the older default accounts', async () => {
	const { vault, ledger } = setup();
	const old = new Ledger({ vault } as unknown as App, () => 'Financial planning');
	const saved = await old.addAccount('Существующий счёт', 'RUB', '100', '');
	const oldFile = vault.getFileByPath(saved.file.path);
	assert.ok(oldFile);
	const original = await vault.cachedRead(oldFile);
	const [rub, usd] = await Promise.all([
		ledger.addAccount('Новый счёт', 'RUB', '20 000', ''),
		ledger.addAccount('Валютный счёт', 'USD', '', ''),
	]);
	assert.match(rub.file.path, /^Бюджет\/Журнал\/Accounts\//);
	assert.match(usd.file.path, /^Бюджет\/Журнал\/Accounts\//);
	assert.equal(await vault.cachedRead(oldFile), original);
	assert.deepEqual(new Set((await ledger.snapshot()).accounts.map((entry) => entry.id)), new Set([saved.id, rub.id, usd.id]));
});

void test('expenses and transfers update balances while only the fee enters spending', async () => {
	const { ledger } = setup();
	const rub = await ledger.addAccount('Рубли', 'RUB', '20000', '');
	const usd = await ledger.addAccount('Доллары', 'USD', '', '');
	await ledger.savePayment({ type: 'expense', date: '2024-03-02', amount: '125,50', category: 'Продукты/Овощи', account: rub, note: '' });
	await ledger.savePayment({ type: 'income', date: '2024-03-03', amount: '3000', category: 'Доход', account: rub, note: '' });
	await ledger.saveTransfer({ from: rub, to: usd, date: '2024-03-04', outgoing: '9500', incoming: '100', fee: '150', note: '', service: 'Тест' });
	const snapshot = await ledger.snapshot();
	const report = overview(snapshot, '2024-03');
	assert.equal(report.entries.length, 3);
	assert.deepEqual(report.totals, [
		{ currency: 'RUB', balance: 1_322_450n, income: 300_000n, expense: 27_550n },
		{ currency: 'USD', balance: 10_000n, income: 0n, expense: 0n },
	]);
	const { operations } = collectAnalytics(snapshot);
	assert.deepEqual(expenseLines(operations, 'RUB').map(({ category, amount }) => [category, amount]), [
		[['Продукты', 'Овощи'], 12_550n], [['Комиссии за переводы'], 15_000n],
	]);
	assert.deepEqual(cashFlow(operations, 'RUB', '2024-03', 2), [
		{ month: '2024-02', income: null, expense: null, net: null },
		{ month: '2024-03', income: 300_000n, expense: 27_550n, net: 272_450n },
	]);
	assert.deepEqual(dailyExpenses(operations, 'RUB', '2024-03', '2024-03-04').at(-1), {
		date: '2024-03-04', priorDate: '2024-02-04', daily: 15_000n, cumulative: 27_550n, previous: null,
	});
});

void test('same-currency transfers reject invalid accounts and use one amount', async () => {
	const { ledger } = setup();
	const from = await ledger.addAccount('Счёт списания', 'RUB', '100', '');
	const to = await ledger.addAccount('Счёт зачисления', 'RUB', '', '');
	const transfer = { from, to, date: '2024-03-03', outgoing: '25', incoming: '999', fee: '1', note: '', service: '' };
	await assert.rejects(ledger.saveTransfer({ ...transfer, to: from }), /Выберите два разных счёта/);
	await assert.rejects(ledger.saveTransfer({ ...transfer, date: '2024-02-30' }), /Укажите дату перевода/);
	await assert.rejects(ledger.saveTransfer({ ...transfer, fee: '-1' }), /Введите комиссию/);
	await ledger.saveTransfer(transfer);
	const snapshot = await ledger.snapshot();
	assert.equal(snapshot.entries.length, 1);
	const entry = snapshot.entries[0];
	assert.ok(entry?.type === 'transfer');
	assert.equal(entry.to_amount_minor, 2500);
	assert.equal(overview(snapshot, '2024-03').totals[0]?.expense, 100n);
});

void test('snapshots set the opening balance on their day and preserve the snapshot marker', async () => {
	const { ledger } = setup();
	const account = await ledger.addAccount('Карта', 'RUB', '1000', '');
	const expense = { type: 'expense' as const, amount: '100', category: 'Тест', account, note: '' };
	await ledger.savePayment({ ...expense, date: '2024-03-01' });
	await ledger.savePayment({ ...expense, date: '2024-03-02' });
	await ledger.saveBalanceSnapshot(account, '2024-03-02', '800');
	const snapshot = await ledger.snapshot();
	assert.equal(overview(snapshot, '2024-03').balances.get(account.id), 70_000n);
	const history = balanceHistory(collectAnalytics(snapshot), new Set([account.id]), '2024-03-01', '2024-03-03');
	assert.deepEqual(history.map(({ totals, markers }) => [totals.RUB, markers.has('RUB')]), [
		[90_000n, false], [70_000n, true], [70_000n, false],
	]);
});

void test('a note at a reserved path is reported and left intact', async () => {
	const { vault, ledger } = setup();
	await vault.createFolder('Бюджет');
	const note = await vault.create('Бюджет/Журнал', 'Existing note');
	await assert.rejects(ledger.prepareRoot('Бюджет/Журнал'), /занят файлом/);
	assert.equal(await vault.cachedRead(note), 'Existing note');
});
