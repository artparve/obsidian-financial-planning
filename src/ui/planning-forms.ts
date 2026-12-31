import { currencySymbols, moneyInput } from '../finance/money';
import { type Goal } from '../finance/planning';
import { localDate } from '../finance/records';
import { EntryModal } from './entry-modal';
import { accountField, amountField, inputField } from './fields';
import { type FormContext } from './finance-forms';

export function createSnapshotModal(context: FormContext, accountId = ''): EntryModal {
	return new EntryModal(context.app, 'Добавить снимок остатка', () => context.notify('Снимок сохранён.'), async (form) => {
		const { accounts } = await context.snapshot();
		const date = inputField(form, 'Дата снимка', localDate(), 'date');
		const account = accountField(form, 'Счёт', accounts, accountId || (accounts.length === 1 ? accounts[0]?.id ?? '' : ''));
		const amount = amountField(form, 'Остаток на начало дня', '', '—');
		form.createDiv({ cls: 'fp-muted', text: 'Операции за выбранный день учитываются после снимка. Повторный снимок обновит остаток на эту дату.' });
		const debtHint = form.createDiv({ cls: 'fp-muted', text: 'Укажите долг по кредитке со знаком минус.' });
		const update = () => {
			const selected = accounts.find((item) => item.id === account.value);
			amount.unit.setText(selected ? currencySymbols[selected.currency] : '—');
			debtHint.hidden = selected?.account_kind !== 'credit';
		};
		account.onchange = update;
		update();
		return async () => {
			await context.ledger.saveBalanceSnapshot(accounts.find((item) => item.id === account.value), date.value, amount.input.value);
			context.refresh();
		};
	});
}

export function createGoalModal(context: FormContext, goal?: Goal): EntryModal {
	return new EntryModal(context.app, goal ? 'Редактировать цель' : 'Добавить цель',
		() => context.notify('Цель сохранена.'), async (form) => {
			const { accounts } = await context.snapshot();
			const name = inputField(form, 'Название цели', goal?.name ?? '');
			const row = form.createDiv({ cls: 'fp-form-grid' });
			const amount = amountField(row, 'Целевая сумма', goal ? moneyInput(goal.amount) : '', goal ? currencySymbols[goal.currency] : '—');
			const deadline = inputField(row, 'Плановый срок', goal?.deadline ?? '', 'date');
			const fieldset = form.createEl('fieldset', { cls: 'fp-goal-accounts' });
			fieldset.createEl('legend', { text: 'Счета цели' });
			const options = accounts.map((account) => {
				const label = fieldset.createEl('label');
				const input = label.createEl('input', { type: 'checkbox', attr: { 'aria-label': account.name } });
				input.checked = goal?.accounts.includes(account.id) ?? accounts.length === 1;
				label.createSpan({ text: `${account.name} · ${account.currency}` });
				return { input, account };
			});
			if (!options.length) fieldset.createDiv({ cls: 'fp-muted', text: 'Создайте счёт перед добавлением цели.' });
			const selected = () => options.filter((option) => option.input.checked).map((option) => option.account);
			const update = () => {
				const currencies = new Set(selected().map((account) => account.currency));
				const currency = [...currencies][0];
				amount.unit.setText(currencies.size === 1 && currency ? currencySymbols[currency] : '—');
			};
			for (const { input } of options) input.onchange = update;
			update();
			return async () => {
				await context.ledger.saveGoal(name.value, amount.input.value, deadline.value, selected(), goal);
				context.refresh();
			};
		});
}
