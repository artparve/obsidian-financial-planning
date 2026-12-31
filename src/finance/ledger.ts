import { getFrontMatterInfo, stringifyYaml, TFile, TFolder, type App } from 'obsidian';
import { canTransfer } from './credit';
import { parseMinorUnits, type Currency } from './money';
import { emptyPlan, planFile, readPlan, writePlan, type Goal, type Planning } from './planning';
import { newRecordId } from './record-id';
import {
	accountsFolder, defaultDataRoot, entryFolders, getProperties, isEntryDate, localDate, readAccount, readEntry,
	type Account, type Entry, type Payment, type Transfer,
} from './records';

export interface Snapshot extends Planning {
	accounts: Account[];
	entries: Entry[];
}

export interface PaymentInput {
	type: Payment['type'];
	date: string;
	amount: string;
	category: string;
	account: Account | undefined;
	note: string;
	spending_kind?: Payment['spending_kind'];
}

export interface TransferInput {
	date: string;
	from: Account | undefined;
	to: Account | undefined;
	outgoing: string;
	incoming: string;
	fee: string;
	note: string;
	service: string;
}

export class Ledger {
	constructor(private readonly app: App, private readonly dataRoot: () => string) {}

	async snapshot(): Promise<Snapshot> {
		const [accounts, plan, ...groups] = await Promise.all([
			Promise.all(this.storedNotes(accountsFolder).map((file) => this.readAccount(file))),
			this.dataRoot() ? readPlan(this.app.vault, this.writePath(planFile)) : emptyPlan(),
			...Object.values(entryFolders).map((folder) => Promise.all(this.storedNotes(folder).map((file) => this.readEntry(file)))),
		]);
		return {
			...plan,
			accounts: accounts.filter((account) => account !== null).sort((a, b) => a.name.localeCompare(b.name, 'ru')),
			entries: groups.flat().filter((entry) => entry !== null)
				.sort((a, b) => b.date.localeCompare(a.date) || b.file.stat.ctime - a.file.stat.ctime),
		};
	}

	async addAccount(nameInput: string, currency: Currency, balanceInput: string, bank: string, credit?: { limit: string }): Promise<Account> {
		const name = nameInput.trim();
		if (!name) throw new Error('Введите название счёта.');

		const balance = parseMinorUnits(balanceInput.trim() || '0');
		if (credit && (balance === null || balance < 0)) throw new Error('Введите начальный долг от нуля с точностью до двух знаков.');
		if (balance === null) throw new Error('Введите начальный остаток числом с точностью до двух знаков.');

		const id = newRecordId();
		const fields = credit ? {
			account_kind: 'credit' as const, opening_balance_minor: balance === 0 ? 0 : -balance,
			credit_limit_minor: positiveAmount(credit.limit, 'Введите кредитный лимит больше нуля с точностью до двух знаков.'),
		} : { account_kind: 'regular' as const, opening_balance_minor: balance };
		const data = { type: 'account' as const, id, name, currency, bank: bank.trim() || undefined, ...fields };
		const basename = name.replace(/[^\p{L}\p{N} -]+/gu, ' ').trim().slice(0, 60).trimEnd() || 'Account';
		const file = await this.createNote(this.writePath(accountsFolder), `${basename} ${currency} ${id.slice(0, 8)}`, data);
		return { ...data, file };
	}

	async savePayment(input: PaymentInput, previous?: Payment): Promise<void> {
		const amount = positiveAmount(input.amount, 'Введите сумму больше нуля с точностью до двух знаков.');
		const category = input.category.trim();
		if (!category) throw new Error('Введите категорию.');
		if (!isEntryDate(input.date)) throw new Error('Укажите дату операции.');

		const account = await this.requireAccount(input.account);
		await this.saveEntry({
			type: input.type, id: previous?.id ?? newRecordId(), date: input.date,
			amount_minor: amount, currency: account.currency, category, account_id: account.id,
			note: input.note.trim() || undefined, spending_kind: input.spending_kind,
		}, previous);
	}

	async saveTransfer(input: TransferInput, previous?: Transfer): Promise<void> {
		if (!isEntryDate(input.date)) throw new Error('Укажите дату перевода.');
		const [from, to] = await Promise.all([this.requireAccount(input.from), this.requireAccount(input.to)]);
		if (from.id === to.id) throw new Error('Выберите два разных счёта.');
		if (from.account_kind === 'credit') throw new Error('Выберите обычный счёт списания.');
		if (!canTransfer(from, to)) throw new Error('С долларового счёта можно погасить долларовую кредитку.');

		const outgoing = positiveAmount(input.outgoing, 'Введите сумму перевода больше нуля с точностью до двух знаков.');
		const incoming = to.currency === from.currency ? outgoing : positiveAmount(input.incoming, 'Введите зачисленную сумму в долларах.');
		const fee = parseMinorUnits(input.fee.trim() || '0');
		if (fee === null || fee < 0) throw new Error('Введите комиссию от нуля с точностью до двух знаков.');

		await this.saveEntry({
			type: 'transfer', id: previous?.id ?? newRecordId(), date: input.date,
			from_account_id: from.id, to_account_id: to.id, from_currency: from.currency, to_currency: to.currency,
			from_amount_minor: outgoing, to_amount_minor: incoming, fee_minor: fee,
			note: input.note.trim() || undefined, service: input.service.trim() || undefined,
		}, previous);
	}

	async saveBalanceSnapshot(accountInput: Account | undefined, date: string, value: string): Promise<void> {
		if (!isEntryDate(date) || date > localDate()) throw new Error('Укажите дату снимка не позднее сегодняшней.');
		const amount = parseMinorUnits(value);
		if (amount === null) throw new Error('Введите остаток с точностью до двух знаков.');
		const account = await this.requireAccount(accountInput);
		await this.updatePlan((plan) => {
			plan.snapshots = plan.snapshots.filter((entry) => entry.accountId !== account.id || entry.date !== date);
			plan.snapshots.push({ accountId: account.id, currency: account.currency, date, amount });
		});
	}

	async saveGoal(nameInput: string, value: string, deadline: string, accounts: Account[], previous?: Goal): Promise<void> {
		const name = nameInput.trim();
		if (!name) throw new Error('Введите название цели.');
		const amount = positiveAmount(value, 'Введите целевую сумму больше нуля.');
		if (deadline && !isEntryDate(deadline)) throw new Error('Укажите корректный срок цели.');
		const selected = await Promise.all(accounts.map((account) => this.requireAccount(account)));
		const currency = selected[0]?.currency;
		if (!currency) throw new Error('Выберите хотя бы один счёт.');
		if (selected.some((account) => account.currency !== currency)) throw new Error('Выберите счета в одной валюте.');
		const goal: Goal = { id: previous?.id ?? newRecordId(), name, amount, deadline: deadline || null,
			currency, accounts: selected.map((account) => account.id) };
		await this.updatePlan((plan) => {
			const index = plan.goals.findIndex((entry) => entry.id === goal.id);
			if (index < 0) plan.goals.push(goal);
			else plan.goals[index] = goal;
		});
	}

	private async updatePlan(update: (plan: Planning) => void): Promise<void> {
		const path = this.writePath(planFile);
		await this.prepareRoot(this.dataRoot());
		await writePlan(this.app.vault, path, update);
	}

	async removeEntry(entry: Entry): Promise<void> {
		if (!this.hasEntryFile(entry) || (await this.readEntry(entry.file))?.id !== entry.id) {
			throw new Error('Операция уже изменилась или была удалена.');
		}
		await this.app.fileManager.trashFile(entry.file);
	}

	private async saveEntry(data: Omit<Payment, 'file'> | Omit<Transfer, 'file'>, previous?: Entry): Promise<void> {
		if (!previous) {
			await this.createNote(this.writePath(entryFolders[data.type]), `${data.date} ${data.id.slice(0, 8)}`, data);
			return;
		}
		if (!this.hasEntryFile(previous)) throw new Error('Операция была перемещена или удалена.');
		await this.app.vault.process(previous.file, (content) => {
			const properties = getProperties(content);
			if (previous.id !== properties?.id || previous.type !== properties.type) {
				throw new Error('Операция уже изменилась. Откройте её заново.');
			}
			const body = content.slice(getFrontMatterInfo(content).contentStart);
			return noteContent({ ...properties, ...data }) + body;
		});
	}

	private hasEntryFile(entry: Entry): boolean {
		return this.paths(entryFolders[entry.type]).includes(entry.file.parent?.path ?? '')
			&& this.app.vault.getFileByPath(entry.file.path) === entry.file;
	}

	private async requireAccount(account: Account | undefined): Promise<Account> {
		if (!account) throw new Error('Выберите счёт.');
		const current = this.paths(accountsFolder).includes(account.file.parent?.path ?? '')
			&& this.app.vault.getFileByPath(account.file.path) === account.file ? await this.readAccount(account.file) : null;
		if (current?.id !== account.id || current.currency !== account.currency) {
			throw new Error('Счёт изменился или был удалён. Откройте форму заново.');
		}
		return current;
	}

	prepareRoot(path: string): Promise<void> {
		return this.ensureFolder(path);
	}

	writePath(name: string): string {
		const root = this.dataRoot();
		if (!root) throw new Error('Сначала выберите папку данных.');
		return `${root}/${name}`;
	}

	private paths(name: string): string[] {
		const root = this.dataRoot();
		if (!root) return [];
		return root === defaultDataRoot ? [`${root}/${name}`] : [`${root}/${name}`, `${defaultDataRoot}/${name}`];
	}

	private storedNotes(name: string): TFile[] {
		return this.paths(name).flatMap((path) => this.notes(path));
	}

	private async readAccount(file: TFile): Promise<Account | null> {
		return readAccount(file, getProperties(await this.app.vault.cachedRead(file)));
	}

	private async readEntry(file: TFile): Promise<Entry | null> {
		return readEntry(file, getProperties(await this.app.vault.cachedRead(file)));
	}

	private notes(path: string): TFile[] {
		return this.getFolder(path)?.children.filter((file): file is TFile => file instanceof TFile && file.extension === 'md') ?? [];
	}

	private getFolder(path: string): TFolder | null {
		const entry = this.app.vault.getAbstractFileByPath(path);
		if (!entry || entry instanceof TFolder) return entry;
		throw new Error(`Путь «${path}» занят файлом.`);
	}

	private async ensureFolder(path: string): Promise<void> {
		if (this.getFolder(path)) return;
		const separator = path.lastIndexOf('/');
		if (separator >= 0) await this.ensureFolder(path.slice(0, separator));
		try {
			await this.app.vault.createFolder(path);
		} catch (error) {
			if (!this.getFolder(path)) throw error;
		}
	}

	private async createNote(folder: string, basename: string, properties: object): Promise<TFile> {
		await this.ensureFolder(folder);
		return this.app.vault.create(`${folder}/${basename}.md`, noteContent(properties));
	}
}

function positiveAmount(input: string, message: string): number {
	const value = parseMinorUnits(input);
	if (value === null || value <= 0) throw new Error(message);
	return value;
}

function noteContent(properties: object): string {
	return `---\n${stringifyYaml(properties).trimEnd()}\n---\n`;
}
