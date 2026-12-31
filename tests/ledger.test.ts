import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type App } from 'obsidian';
import { collectAnalytics } from '../src/finance/analytics-data';
import { balanceHistory } from '../src/finance/balance-history';
import { cashFlow, dailyExpenses, expenseLines } from '../src/finance/cashflow';
import { creditActivity, creditPortfolio, creditPosition } from '../src/finance/credit';
import { Ledger } from '../src/finance/ledger';
import { overview } from '../src/finance/overview';
import { getProperties } from '../src/finance/records';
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
	const oldProperties = getProperties(await vault.cachedRead(oldFile));
	assert.ok(oldProperties);
	delete oldProperties.account_kind;
	const original = await vault.process(oldFile, () => `---\n${JSON.stringify(oldProperties)}\n---\n`);
	const [rub, usd] = await Promise.all([
		ledger.addAccount('Новый счёт', 'RUB', '20 000', ''),
		ledger.addAccount('Валютный счёт', 'USD', '', ''),
	]);
	assert.match(rub.file.path, /^Бюджет\/Журнал\/Accounts\//);
	assert.match(usd.file.path, /^Бюджет\/Журнал\/Accounts\//);
	assert.equal(await vault.cachedRead(oldFile), original);
	const accounts = (await ledger.snapshot()).accounts;
	assert.deepEqual(new Set(accounts.map((entry) => entry.id)), new Set([saved.id, rub.id, usd.id]));
	assert.equal(accounts.find((entry) => entry.id === saved.id)?.account_kind, 'regular');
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

void test('credit accounts store a signed opening debt and require a positive limit', async () => {
	const { vault, ledger } = setup();
	await assert.rejects(ledger.addAccount('Карта', 'RUB', '-1', '', { limit: '100000' }), /начальный долг/);
	for (const limit of ['', '0', '-1', '123,456']) {
		await assert.rejects(ledger.addAccount('Карта', 'RUB', '', '', { limit }), /кредитный лимит/);
	}
	const card = await ledger.addAccount('Кредитная карта', 'RUB', '30000', '', { limit: '100000' });
	const file = vault.getFileByPath(card.file.path);
	assert.ok(file);
	const properties = getProperties(await vault.cachedRead(file));
	assert.equal(properties?.account_kind, 'credit');
	assert.equal(properties?.credit_limit_minor, 10_000_000);
	assert.equal(properties?.opening_balance_minor, -3_000_000);
	const snapshot = await ledger.snapshot();
	assert.deepEqual(snapshot.accounts, [card]);
	assert.equal(overview(snapshot, '2024-03').totals[0]?.balance, -3_000_000n);
});

void test('purchases increase credit debt and repayments move principal without adding income or expense', async () => {
	const { ledger } = setup();
	const from = await ledger.addAccount('Обычный счёт', 'RUB', '50000', '');
	const card = await ledger.addAccount('Кредитная карта', 'RUB', '30000', '', { limit: '100000' });
	assert.equal(card.account_kind, 'credit');
	await ledger.savePayment({ type: 'expense', date: '2024-03-02', amount: '5000', category: 'Продукты', account: card, note: '' });
	const afterCharge = overview(await ledger.snapshot(), '2024-03');
	assert.equal(afterCharge.balances.get(card.id), -3_500_000n);
	const payment = { from, to: card, date: '2024-03-03', outgoing: '10000', incoming: '', fee: '50', note: '', service: '' };
	await assert.rejects(ledger.saveTransfer({ ...payment, from: card, to: from }), /обычный счёт списания/);
	await ledger.saveTransfer(payment);
	const snapshot = await ledger.snapshot();
	const totals = overview(snapshot, '2024-03');
	assert.deepEqual(totals.totals, [{ currency: 'RUB', balance: 1_495_000n, income: 0n, expense: 505_000n }]);
	assert.equal(totals.balances.get(from.id), 3_995_000n);
	const balance = totals.balances.get(card.id);
	assert.equal(balance, -2_500_000n);
	assert.deepEqual(creditPosition(card, balance ?? 0n), {
		debt: 2_500_000n, limit: 10_000_000n, available: 7_500_000n, ownFunds: 0n,
	});
	const data = collectAnalytics(snapshot);
	assert.deepEqual(creditActivity(data.operations, new Set([card.id]), 'RUB', '2024-03', 2), [
		{ month: '2024-02', charges: null, repayments: null }, { month: '2024-03', charges: 500_000n, repayments: 1_000_000n },
	]);
	const history = balanceHistory(data, new Set([card.id]), '2024-03-02', '2024-03-03', false, 'debt');
	assert.deepEqual(history.map(({ totals: point }) => point.RUB), [3_500_000n, 2_500_000n]);
});

void test('repayments to dollar cards use the credited amount and the source currency for fees', async () => {
	const { ledger } = setup();
	const rub = await ledger.addAccount('Рубли', 'RUB', '20000', '');
	const usd = await ledger.addAccount('Доллары', 'USD', '500', '');
	const card = await ledger.addAccount('Кредитка USD', 'USD', '200', '', { limit: '1000' });
	const transfer = { from: usd, to: card, date: '2024-03-01', outgoing: '25', incoming: '999', fee: '1', note: '', service: '' };
	await assert.rejects(ledger.saveTransfer({ ...transfer, to: rub }), /долларовую кредитку/);
	await ledger.saveTransfer(transfer);
	await ledger.saveTransfer({ ...transfer, from: rub, date: '2024-03-02', outgoing: '9500', incoming: '100', fee: '10' });
	const snapshot = await ledger.snapshot();
	const report = overview(snapshot, '2024-03');
	assert.equal(report.balances.get(card.id), -7_500n);
	assert.equal(report.balances.get(usd.id), 47_400n);
	assert.equal(report.totals.find(({ currency }) => currency === 'USD')?.expense, 100n);
	assert.equal(report.totals.find(({ currency }) => currency === 'RUB')?.expense, 1000n);
	assert.deepEqual(creditActivity(collectAnalytics(snapshot).operations, new Set([card.id]), 'USD', '2024-03', 1), [
		{ month: '2024-03', charges: 0n, repayments: 12_500n },
	]);
});

void test('portfolio debt and available credit sum individual cards without offsetting overpayments', async () => {
	const { ledger } = setup();
	const owing = await ledger.addAccount('Сверх лимита', 'RUB', '1100', '', { limit: '1000' });
	const prepaid = await ledger.addAccount('С переплатой', 'RUB', '', '', { limit: '2000' });
	assert.ok(owing.account_kind === 'credit' && prepaid.account_kind === 'credit');
	await ledger.saveBalanceSnapshot(owing, '2024-03-01', '-1100');
	await ledger.saveBalanceSnapshot(prepaid, '2024-03-01', '500');
	const snapshot = await ledger.snapshot();
	const { cards, total } = creditPortfolio([owing, prepaid], overview(snapshot, '2024-03').balances);
	assert.equal(cards[0]?.available, 0n);
	assert.equal(cards[1]?.available, 200_000n);
	assert.deepEqual(total, { debt: 110_000n, available: 200_000n, limit: 300_000n, ownFunds: 50_000n });
	const history = balanceHistory(collectAnalytics(snapshot), new Set([owing.id, prepaid.id]), '2024-03-01', '2024-03-01', false, 'debt');
	assert.equal(history[0]?.totals.RUB, 110_000n);
	assert.ok(history[0]?.markers.has('RUB'));
});
