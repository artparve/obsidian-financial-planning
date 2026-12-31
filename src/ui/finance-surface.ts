import { MarkdownRenderChild, setIcon } from 'obsidian';
import { creditPosition } from '../finance/credit';
import { type Snapshot } from '../finance/ledger';
import { formatMoney } from '../finance/money';
import { overview, type CurrencyTotal } from '../finance/overview';
import { isMonth } from '../finance/periods';
import { localDate, type Account, type Entry } from '../finance/records';
import { renderCreditMetrics } from './credit-analytics';
import { actionButton, inputField, monthField, selectField } from './fields';
import { matchesEntry, operationLabels, renderJournal } from './journal';

export type SurfaceMode = 'dashboard' | 'sidebar' | 'summary' | 'accounts' | 'operations';

export interface SurfaceContext {
	snapshot(): Promise<Snapshot>;
	subscribe(listener: () => void): () => void;
	addAccount: () => void;
	expense: () => void;
	income: () => void;
	transfer: () => void;
	edit(entry: Entry): void;
	remove(entry: Entry): void;
	dashboard: () => void;
	sidebar: () => void;
	openAnalytics: () => void;
}

const monthFormat = new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric' });

export class FinanceSurface extends MarkdownRenderChild {
	private root?: HTMLElement;
	private data?: Snapshot;
	private revision = 0;
	private month = localDate().slice(0, 7);
	private filters = { account: '', type: '', query: '' };
	private content?: HTMLElement;
	private journal?: HTMLElement;

	constructor(container: HTMLElement, private readonly mode: SurfaceMode, private readonly context: SurfaceContext) {
		super(container);
	}

	onload(): void {
		this.root = this.containerEl.createDiv({ cls: `fp-surface fp-${this.mode}` });
		this.renderHeader(this.root);
		this.content = this.root.createDiv({ cls: 'fp-surface-content', attr: { 'aria-busy': 'true' } });
		this.content.createDiv({ cls: 'fp-empty', text: 'Загрузка бюджета…' });
		this.register(this.context.subscribe(() => { void this.refresh(); }));
		void this.refresh();
	}

	onunload(): void {
		this.revision++;
		this.root?.remove();
		this.root = undefined;
		this.content = undefined;
		this.journal = undefined;
	}

	private async refresh(): Promise<void> {
		const revision = ++this.revision;
		try {
			const data = await this.context.snapshot();
			if (revision !== this.revision) return;
			this.data = data;
			this.renderContent();
		} catch (error) {
			if (revision !== this.revision || !this.content) return;
			this.content.empty();
			this.content.removeAttribute('aria-busy');
			this.content.createDiv({
				cls: 'fp-empty', text: error instanceof Error ? error.message : 'Не удалось загрузить бюджет.',
			});
		}
	}

	private renderHeader(root: HTMLElement): void {
		if (this.mode === 'accounts' || this.mode === 'operations') return;
		const header = root.createDiv({ cls: 'fp-header' });
		const name = header.createDiv({ cls: 'fp-title' });
		setIcon(name.createSpan({ cls: 'fp-brand-icon', attr: { 'aria-hidden': 'true' } }), 'wallet');
		name.createEl(this.mode === 'dashboard' ? 'h1' : 'h2', { text: 'Бюджет' });
		const actions = header.createDiv({ cls: 'fp-toolbar' });
		if (this.mode === 'summary') {
			actionButton(actions, 'Открыть бюджет', 'arrow-up-right', this.context.dashboard, { iconOnly: true });
			return;
		}
		actionButton(actions, 'Расход', 'minus', this.context.expense, { primary: true });
		actionButton(actions, 'Доход', 'plus', this.context.income);
		actionButton(actions, 'Перевод', 'arrow-left-right', this.context.transfer);
		actionButton(actions, 'Добавить счёт', 'wallet-cards', this.context.addAccount);
		if (this.mode === 'dashboard') actionButton(actions, 'Аналитика', 'bar-chart-3', this.context.openAnalytics);
		if (this.mode === 'dashboard') actionButton(actions, 'Боковая панель бюджета', 'panel-right', this.context.sidebar, { iconOnly: true });
		else actionButton(actions, 'Открыть бюджет', 'arrow-up-right', this.context.dashboard, { iconOnly: true });
	}

	private renderContent(): void {
		if (!this.content || !this.data) return;
		const { accounts } = this.data;
		const report = overview(this.data, this.month);
		this.content.empty();
		this.content.removeAttribute('aria-busy');
		this.journal = undefined;
		const monthPicker = this.mode === 'dashboard';

		if (monthPicker || this.mode === 'summary' || this.mode === 'sidebar') {
			const section = this.content.createEl('section', { cls: 'fp-section' });
			const heading = section.createDiv({ cls: 'fp-section-heading' });
			heading.createEl('h2', { text: 'Сводка' });
			if (monthPicker) {
				const picker = monthField(heading, 'Месяц', this.month);
				picker.onchange = () => {
					if (!isMonth(picker.value)) { picker.value = this.month; return; }
					this.month = picker.value;
					this.renderContent();
				};
			} else heading.createSpan({ cls: 'fp-muted', text: monthFormat.format(new Date(`${this.month}-01T12:00:00`)) });
			const cards = section.createDiv({ cls: 'fp-total-grid' });
			for (const total of report.totals) this.renderTotal(cards, total, accounts.some((account) =>
				account.account_kind === 'credit' && account.currency === total.currency));
			if (!report.totals.length) cards.createDiv({ cls: 'fp-empty', text: 'Создайте счёт, чтобы увидеть сводку.' });
		}

		if (this.mode !== 'operations') {
			const section = this.content.createEl('section', { cls: 'fp-section' });
			section.createEl('h2', { text: 'Счета' });
			const cards = section.createDiv({ cls: 'fp-account-grid' });
			for (const account of accounts) this.renderAccount(cards, account, report.balances.get(account.id) ?? 0n);
			if (!accounts.length) {
				const empty = cards.createDiv({ cls: 'fp-empty' });
				actionButton(empty, 'Добавить счёт', 'plus', this.context.addAccount);
			}
		}

		if (this.mode === 'accounts' || this.mode === 'summary') return;
		const section = this.content.createEl('section', { cls: 'fp-section' });
		section.createEl('h2', { text: monthPicker ? 'Журнал операций' : 'Последние операции' });
		if (monthPicker) this.renderFilters(section, accounts);
		this.journal = section.createDiv({ cls: 'fp-journal' });
		this.renderOperations(report.entries);
	}

	private renderTotal(parent: HTMLElement, total: CurrencyTotal, includesCredit: boolean): void {
		const card = parent.createDiv({ cls: 'fp-total-card' });
		const label = card.createDiv({ cls: 'fp-total-label' });
		label.createSpan({ text: includesCredit ? 'Чистый остаток' : 'Общий остаток' });
		label.createSpan({ cls: 'fp-currency', text: total.currency });
		card.createDiv({ cls: 'fp-total-value', text: formatMoney(total.balance, total.currency) });
		const flow = card.createDiv({ cls: 'fp-flow' });
		const peak = total.income > total.expense ? total.income : total.expense;
		for (const [type, name] of [['income', 'Доходы'], ['expense', 'Расходы']] as const) {
			const item = flow.createDiv({ cls: `fp-flow-${type}` });
			const value = item.createDiv({ cls: 'fp-flow-value' });
			value.createSpan({ cls: 'fp-muted', text: name });
			value.createEl('strong', { text: formatMoney(total[type], total.currency) });
			const meter = item.createDiv({ cls: 'fp-meter', attr: { 'aria-hidden': 'true' } });
			const width = peak ? Number(total[type] * 100n / peak) : 0;
			meter.createDiv().style.width = `${width}%`;
		}
	}

	private renderAccount(parent: HTMLElement, account: Account, balance: bigint): void {
		const isDashboard = this.mode === 'dashboard';
		const card = isDashboard ? parent.createEl('button', {
			cls: 'fp-account-card', attr: {
				type: 'button', 'aria-label': `Операции счёта ${account.name}`,
				'aria-pressed': String(this.filters.account === account.id),
			},
		}) : parent.createDiv({ cls: 'fp-account-card' });
		const icon = card.createSpan({ cls: 'fp-account-icon', attr: { 'aria-hidden': 'true' } });
		setIcon(icon, account.account_kind !== 'credit' && account.currency === 'USD' ? 'banknote' : 'credit-card');
		const info = card.createDiv({ cls: 'fp-account-info' });
		info.createEl('strong', { text: account.name });
		const details = [account.currency, account.bank, account.account_kind === 'credit' ? 'Кредитка' : ''].filter(Boolean).join(' · ');
		info.createDiv({ cls: 'fp-muted', text: details });
		if (account.account_kind === 'credit') {
			card.addClass('fp-credit-account');
			renderCreditMetrics(card, creditPosition(account, balance), account.currency);
		} else card.createEl('strong', { cls: 'fp-account-balance', text: formatMoney(balance, account.currency) });
		if (isDashboard) {
			card.onclick = () => {
				this.filters.account = this.filters.account === account.id ? '' : account.id;
				this.renderContent();
				this.journal?.scrollIntoView({ block: 'nearest' });
			};
		}
	}

	private renderFilters(parent: HTMLElement, accounts: Account[]): void {
		const filters = parent.createDiv({ cls: 'fp-filters' });
		const search = inputField(filters, 'Поиск', this.filters.query, 'search', 'Категория или счёт');
		const type = selectField(filters, 'Тип операции');
		type.add(new Option('Все операции', ''));
		for (const [value, label] of Object.entries(operationLabels)) type.add(new Option(label, value));
		type.value = this.filters.type;
		const account = selectField(filters, 'Счёт');
		account.add(new Option('Все счета', ''));
		for (const item of accounts) account.add(new Option(`${item.name} · ${item.currency}`, item.id));
		if (!accounts.some((item) => item.id === this.filters.account)) this.filters.account = '';
		account.value = this.filters.account;
		const update = () => {
			this.filters = { query: search.value, type: type.value, account: account.value };
			this.renderOperations();
		};
		search.oninput = update;
		type.onchange = update;
		account.onchange = update;
	}

	private renderOperations(monthly?: Entry[]): void {
		if (!this.journal || !this.data) return;
		const { entries, accounts } = this.data;
		const all = this.mode === 'dashboard';
		const byId = new Map(accounts.map((account) => [account.id, account]));
		const query = this.filters.query.trim().toLocaleLowerCase('ru');
		const visible = all
			? (monthly ?? entries.filter((entry) => entry.date.startsWith(this.month + '-')))
				.filter((entry) => matchesEntry(entry, this.filters.account, this.filters.type, query, byId))
			: entries.slice(0, this.mode === 'sidebar' ? 5 : 10);
		renderJournal(this.journal, visible, accounts, all ? this.context : null);
		if (!visible.length) this.journal.createDiv({ cls: 'fp-empty', text: all ? 'За этот период операций нет.' : 'Операций пока нет.' });
	}
}
