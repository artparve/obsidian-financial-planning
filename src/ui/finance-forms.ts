import { type App } from 'obsidian';
import { type Ledger, type Snapshot } from '../finance/ledger';
import { currencySymbols, formatMoney, formatRate, isCurrency, moneyInput, parseMinorUnits, type Currency } from '../finance/money';
import { localDate, type Account, type Entry, type Payment, type Transfer } from '../finance/records';
import { EntryModal } from './entry-modal';
import { accountField, amountField, fillAccounts, inputField, selectField } from './fields';

export interface FormContext {
	app: App;
	ledger: Ledger;
	snapshot(): Promise<Snapshot>;
	refresh(): void;
	notify(message: string): void;
	addAccount(onCreated?: (account: Account) => void, currency?: Currency): void;
	payment(type: Payment['type'], previous?: Payment, draft?: PaymentDraft): void;
	transfer(previous?: Transfer, draft?: TransferDraft): void;
}

interface PaymentDraft {
	amount: string;
	account: string;
	category: string;
	date: string;
	note: string;
	spending_kind?: Payment['spending_kind'];
}

interface TransferDraft {
	from: string;
	to: string;
	outgoing: string;
	incoming: string;
	fee: string;
	date: string;
	note: string;
	service: string;
}

export function createAccountModal(context: FormContext, onCreated?: (account: Account) => void, currencyOnly?: Currency): EntryModal {
	return new EntryModal(context.app, 'Добавить счёт', () => context.notify('Счёт добавлен.'), (form) => {
		const name = inputField(form, 'Название', '', 'text', 'Например, основная карта');
		const bank = inputField(form, 'Банк', '', 'text', 'Необязательно');
		const row = form.createDiv({ cls: 'fp-form-grid' });
		const currency = selectField(row, 'Валюта');
		if (currencyOnly !== 'USD') currency.add(new Option('Российский рубль · RUB', 'RUB'));
		if (currencyOnly !== 'RUB') currency.add(new Option('Доллар США · USD', 'USD'));
		currency.disabled = Boolean(currencyOnly);
		const balance = amountField(row, 'Начальный остаток', '', currencyOnly === 'USD' ? '$' : '₽');
		currency.onchange = () => balance.unit.setText(currency.value === 'USD' ? '$' : '₽');

		return async () => {
			if (!isCurrency(currency.value)) throw new Error('Выберите валюту счёта.');
			const account = await context.ledger.addAccount(name.value, currency.value, balance.input.value, bank.value);
			context.refresh();
			return onCreated ? () => onCreated(account) : undefined;
		};
	});
}

export function createPaymentModal(
	context: FormContext, type: Payment['type'], previous?: Payment, draft?: PaymentDraft,
): EntryModal {
	const title = type === 'expense' ? 'Расход' : 'Доход';
	return new EntryModal(context.app, previous ? `Редактировать ${title.toLowerCase()}` : `Добавить ${title.toLowerCase()}`,
		() => context.notify(previous ? 'Операция обновлена.' : `${title} добавлен.`), async (form) => {
			const { accounts, entries } = await context.snapshot();
			const payment = draft ?? {
				amount: previous ? moneyInput(previous.amount_minor) : '',
				account: previous?.account_id ?? recentAccount(entries, type) ?? (accounts.length === 1 ? accounts[0]?.id ?? '' : ''),
				category: previous?.category ?? '',
				date: previous?.date ?? localDate(),
				note: previous?.note ?? '',
				spending_kind: previous?.spending_kind,
			};
			const amount = amountField(form, 'Сумма', payment.amount, '—');
			amount.input.parentElement?.addClass('fp-amount-primary');
			const category = inputField(form, 'Категория', payment.category, 'text', type === 'expense' ? 'Например, Продукты/Овощи' : 'Например, зарплата');
			const suggestions = [...new Set(entries.flatMap((entry) => entry.type === type ? [entry.category] : []))].slice(0, 4);
			if (suggestions.length) {
				const chips = form.createDiv({ cls: 'fp-chips', attr: { 'aria-label': 'Недавние категории' } });
				for (const suggestion of suggestions) {
					const chip = chips.createEl('button', { text: suggestion, attr: { type: 'button' } });
					chip.onclick = () => { category.value = suggestion; };
				}
			}

			const row = form.createDiv({ cls: 'fp-form-grid fp-payment-details' });
			const date = inputField(row, 'Дата', payment.date, 'date');
			const account = accountField(row, type === 'expense' ? 'Счёт списания' : 'Счёт зачисления', accounts, payment.account, () => {
				const current = { amount: amount.input.value, date: date.value, category: category.value,
					note: note.value, spending_kind: spendingKind() };
				context.addAccount((created) => context.payment(type, previous, { ...current, account: created.id }));
			});
			const details = form.createDiv({ cls: 'fp-form-grid' });
			const note = inputField(details, 'Описание', payment.note, 'text', 'Необязательно');
			const kind = type === 'expense' ? selectField(details, 'Тип траты') : null;
			if (kind) {
				kind.add(new Option('Без отметки', ''));
				kind.add(new Option('Обязательная', 'fixed'));
				kind.add(new Option('Необязательная', 'variable'));
				kind.value = payment.spending_kind ?? '';
			}
			const spendingKind = (): Payment['spending_kind'] => {
				const value = kind?.value;
				return value === 'fixed' || value === 'variable' ? value : undefined;
			};
			const updateUnit = () => {
				const selected = accounts.find((item) => item.id === account.value);
				amount.unit.setText(selected ? currencySymbols[selected.currency] : '—');
			};
			account.onchange = updateUnit;
			updateUnit();

			return async () => {
				await context.ledger.savePayment({
					type, date: date.value, amount: amount.input.value, category: category.value,
					account: accounts.find((item) => item.id === account.value), note: note.value, spending_kind: spendingKind(),
				}, previous);
				context.refresh();
			};
		});
}

export function createTransferModal(context: FormContext, previous?: Transfer, draft?: TransferDraft): EntryModal {
	return new EntryModal(context.app, previous ? 'Редактировать перевод' : 'Добавить перевод',
		() => context.notify(previous ? 'Перевод обновлён.' : 'Перевод добавлен.'), async (form) => {
			const { accounts } = await context.snapshot();
			const sources = accounts.filter((account) => account.currency === 'RUB');
			const transfer = draft ?? {
				from: previous?.from_account_id ?? (sources.length === 1 ? sources[0]?.id ?? '' : ''),
				to: previous?.to_account_id ?? '',
				outgoing: previous ? moneyInput(previous.from_amount_minor) : '',
				incoming: previous?.to_currency === 'USD' ? moneyInput(previous.to_amount_minor) : '',
				fee: previous?.fee_minor ? moneyInput(previous.fee_minor) : '',
				date: previous?.date ?? localDate(),
				note: previous?.note ?? '',
				service: previous?.service ?? '',
			};
			const selectors = form.createDiv({ cls: 'fp-form-grid' });
			const from = accountField(selectors, 'Счёт списания', sources, transfer.from, () => addForSide('from'));
			const to = accountField(selectors, 'Счёт зачисления', accounts.filter((account) => account.id !== from.value), transfer.to, () => addForSide('to'));
			const amounts = form.createDiv({ cls: 'fp-form-grid' });
			const outgoing = amountField(amounts, 'Отправлено', transfer.outgoing, '₽');
			const incoming = amountField(amounts, 'Зачислено', transfer.incoming, '—');
			const details = form.createDiv({ cls: 'fp-form-grid' });
			const fee = amountField(details, 'Комиссия', transfer.fee, '₽');
			const date = inputField(details, 'Дата', transfer.date, 'date');
			const extras = form.createDiv({ cls: 'fp-form-grid' });
			const service = inputField(extras, 'Сервис перевода', transfer.service, 'text', 'Необязательно');
			const note = inputField(extras, 'Описание', transfer.note, 'text', 'Необязательно');
			const preview = form.createDiv({ cls: 'fp-transfer-preview', attr: { 'aria-live': 'polite' } });
			const rateLabel = preview.createDiv();
			const totalLabel = preview.createDiv();
			let dollarDraft = transfer.incoming;
			let previousCurrency: Account['currency'] | undefined;

			function addForSide(side: 'from' | 'to'): void {
				const current = { from: from.value, to: to.value, outgoing: outgoing.input.value,
					incoming: dollarDraft, fee: fee.input.value, date: date.value, note: note.value, service: service.value };
				context.addAccount((created) => context.transfer(previous, { ...current, [side]: created.id }),
					side === 'from' ? 'RUB' : undefined);
			}

			const update = () => {
				const selected = accounts.find((account) => account.id === to.value);
				const currency = selected?.currency;
				incoming.unit.setText(currency ? currencySymbols[currency] : '—');
				incoming.input.readOnly = currency !== 'USD';
				if (currency !== 'USD') incoming.input.value = currency === 'RUB' ? outgoing.input.value : '';
				else if (previousCurrency !== 'USD') incoming.input.value = dollarDraft;
				previousCurrency = currency;

				const sent = parseMinorUnits(outgoing.input.value);
				const received = parseMinorUnits(incoming.input.value);
				const commission = parseMinorUnits(fee.input.value.trim() || '0');
				rateLabel.setText(currency === 'USD' && sent && sent > 0 && received && received > 0
					? `Курс · ${formatRate(sent, received)}` : '');
				totalLabel.setText(sent && sent > 0 && commission !== null && commission >= 0
					? `Всего спишется · ${formatMoney(BigInt(sent) + BigInt(commission), 'RUB')}` : '');
				preview.hidden = !rateLabel.textContent && !totalLabel.textContent;
			};

			from.onchange = () => {
				fillAccounts(to, accounts.filter((account) => account.id !== from.value), to.value);
				update();
			};
			to.onchange = update;
			outgoing.input.oninput = update;
			fee.input.oninput = update;
			incoming.input.oninput = () => { dollarDraft = incoming.input.value; update(); };
			update();

			return async () => {
				await context.ledger.saveTransfer({
					date: date.value, outgoing: outgoing.input.value, incoming: incoming.input.value, fee: fee.input.value,
					from: sources.find((account) => account.id === from.value), to: accounts.find((account) => account.id === to.value),
					note: note.value, service: service.value,
				}, previous);
				context.refresh();
			};
		});
}

export function createRemovalModal(context: FormContext, entry: Entry): EntryModal {
	return new EntryModal(context.app, 'Удалить операцию?', () => context.notify('Операция удалена.'), (form) => {
		form.createEl('p', { cls: 'fp-confirm-copy', text: 'Obsidian применит настройки удаления файлов. Остатки обновятся автоматически.' });
		return async () => {
			await context.ledger.removeEntry(entry);
			context.refresh();
		};
	}, { label: 'Удалить', pending: 'Удаление…', style: 'mod-warning' });
}

function recentAccount(entries: Entry[], type: Payment['type']): string | undefined {
	let latest: Payment | undefined;
	for (const entry of entries) {
		if (entry.type === type && (!latest || entry.file.stat.ctime > latest.file.stat.ctime)) latest = entry;
	}
	return latest?.account_id;
}
