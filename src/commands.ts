import { debounce, Notice, type Plugin, type TFolder } from 'obsidian';
import { collectAnalytics, type AnalyticsData } from './finance/analytics-data';
import { Ledger, type Snapshot } from './finance/ledger';
import { limitsFile, readLimits, saveLimit, type Limit } from './finance/limits';
import { type Currency } from './finance/money';
import { type Goal } from './finance/planning';
import { defaultDataRoot, type Account, type AccountKind, type Entry, type Payment, type Transfer } from './finance/records';
import { requireDataFolder } from './finance/storage-path';
import { FinanceSettingsTab, loadFinanceSettings, type FinanceSettings } from './settings';
import { AnalyticsView, analyticsViewType } from './ui/analytics-view';
import { BudgetView, budgetViewType, sidebarViewType } from './ui/budget-view';
import { DataFolderModal } from './ui/data-folder-picker';
import { EntryModal } from './ui/entry-modal';
import {
	createAccountModal, createPaymentModal, createRemovalModal, createTransferModal, type FormContext,
} from './ui/finance-forms';
import { FinanceSurface, type SurfaceContext } from './ui/finance-surface';
import { createGoalModal, createSnapshotModal } from './ui/planning-forms';

export async function registerFinanceCommands(plugin: Plugin): Promise<void> {
	const settings = await loadFinanceSettings(plugin);
	const controller = new FinanceController(plugin, settings);
	plugin.addSettingTab(new FinanceSettingsTab(plugin, settings, controller.saveDataRoot));
	plugin.addCommand({ id: 'add-account', name: 'Добавить счёт', callback: () => controller.addAccount() });
	plugin.addCommand({ id: 'add-expense', name: 'Добавить расход', callback: controller.expense });
	plugin.addCommand({ id: 'add-income', name: 'Добавить доход', callback: controller.income });
	plugin.addCommand({ id: 'add-transfer', name: 'Добавить перевод', callback: () => controller.transfer() });
	plugin.addCommand({ id: 'open-budget', name: 'Открыть бюджет', callback: controller.dashboard });
	plugin.addCommand({ id: 'open-sidebar', name: 'Открыть боковую панель бюджета', callback: controller.sidebar });
	plugin.addCommand({ id: 'open-analytics', name: 'Открыть аналитику бюджета', callback: controller.openAnalytics });
	plugin.addCommand({ id: 'add-balance-snapshot', name: 'Добавить снимок остатка', callback: () => controller.addSnapshot() });
	plugin.addCommand({ id: 'add-goal', name: 'Добавить цель', callback: () => controller.addGoal() });

	plugin.addRibbonIcon('wallet', 'Бюджет · добавить расход', controller.expense);
	plugin.addRibbonIcon('layout-dashboard', 'Открыть бюджет', controller.dashboard);

	plugin.registerView(budgetViewType, (leaf) => new BudgetView(leaf, 'dashboard', controller));
	plugin.registerView(sidebarViewType, (leaf) => new BudgetView(leaf, 'sidebar', controller));
	plugin.registerView(analyticsViewType, (leaf) => new AnalyticsView(leaf, controller));
	plugin.registerMarkdownCodeBlockProcessor('financial-planning', (source, element, context) => {
		const mode = source.trim().toLowerCase() || 'summary';
		if (mode !== 'summary' && mode !== 'accounts' && mode !== 'operations') {
			element.createDiv({ cls: 'fp-empty', text: 'Укажите summary, accounts или operations.' });
			return;
		}
		context.addChild(new FinanceSurface(element, mode, controller));
	});
	plugin.app.workspace.onLayoutReady(() => {
		if (!settings.dataRoot) controller.chooseDataRoot(controller.dashboard);
	});
}

class FinanceController implements FormContext, SurfaceContext {
	readonly ledger: Ledger;
	private cached?: Promise<Snapshot>;
	private report?: Promise<AnalyticsData>;
	private currentModal?: EntryModal | DataFolderModal;
	private savingDataRoot = false;
	private notice?: Notice;
	private disposed = false;
	private readonly listeners = new Set<() => void>();
	private readonly emit = debounce(() => {
		for (const listener of this.listeners) listener();
	}, 120, true);

	constructor(private readonly plugin: Plugin, private readonly settings: FinanceSettings) {
		this.ledger = new Ledger(this.app, () => settings.dataRoot);
		const handle = (path: string) => {
			const inside = (root: string) => root && (path === root || path.startsWith(root + '/') || root.startsWith(path + '/'));
			if (inside(settings.dataRoot) || inside(defaultDataRoot)) {
				this.refresh();
			}
		};
		const vault = this.app.vault;
		plugin.registerEvent(vault.on('create', (file) => handle(file.path)));
		plugin.registerEvent(vault.on('modify', (file) => handle(file.path)));
		plugin.registerEvent(vault.on('delete', (file) => handle(file.path)));
		plugin.registerEvent(vault.on('rename', (file, before) => { handle(before); handle(file.path); }));
		plugin.register(() => {
			this.disposed = true;
			this.currentModal?.dismiss();
			this.notice?.hide();
			this.emit.cancel();
			this.cached = undefined;
			this.report = undefined;
			this.listeners.clear();
		});
	}

	get app(): Plugin['app'] {
		return this.plugin.app;
	}

	snapshot = (): Promise<Snapshot> => {
		if (this.cached) return this.cached;
		const pending = this.ledger.snapshot().catch((error: unknown) => {
			if (this.cached === pending) this.cached = undefined;
			throw error;
		});
		this.cached = pending;
		return pending;
	};

	refresh = (): void => {
		if (this.disposed) return;
		this.cached = undefined;
		this.report = undefined;
		this.emit();
	};

	analytics = (): Promise<AnalyticsData> => {
		if (this.report) return this.report;
		const pending = this.snapshot().then(collectAnalytics)
			.catch((error: unknown) => {
				if (this.report === pending) this.report = undefined;
				throw error;
			});
		this.report = pending;
		return pending;
	};

	limits = (): Promise<Limit[]> => this.settings.dataRoot
		? readLimits(this.app.vault, this.ledger.writePath(limitsFile)) : Promise.resolve([]);

	setLimit = async (limit: Limit): Promise<void> => {
		const path = this.ledger.writePath(limitsFile);
		await this.ledger.prepareRoot(this.settings.dataRoot);
		await saveLimit(this.app.vault, path, limit);
		this.refresh();
	};

	chooseDataRoot = (after?: () => void): void => {
		if (this.disposed || this.savingDataRoot) return;
		this.showModal(new DataFolderModal(this.app, this.saveDataRoot, after));
	};

	saveDataRoot = async (value: string, folder?: TFolder): Promise<void> => {
		if (this.disposed) throw new Error('Плагин выключен.');
		const path = requireDataFolder(value);
		if (folder && this.app.vault.getFolderByPath(path) !== folder) throw new Error('Папка перемещена или удалена.');
		if (this.savingDataRoot) throw new Error('Папка уже сохраняется.');
		this.savingDataRoot = true;
		try {
			if (!folder) await this.ledger.prepareRoot(path);
			await this.plugin.saveData({ dataRoot: path });
			this.settings.dataRoot = path;
			this.refresh();
			this.notify('Папка данных выбрана.');
		} finally {
			this.savingDataRoot = false;
		}
	};

	subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => { this.listeners.delete(listener); };
	};

	notify = (message: string): void => {
		if (this.disposed) return;
		this.notice?.hide();
		this.notice = new Notice(message, 2200);
	};

	addAccount = (onCreated?: (account: Account) => void, currency?: Currency, kind?: AccountKind): void =>
		this.open(createAccountModal(this, onCreated, currency, kind));
	payment = (type: Payment['type'], previous?: Payment, draft?: Parameters<FormContext['payment']>[2]): void =>
		this.open(createPaymentModal(this, type, previous, draft));
	expense = (): void => this.payment('expense');
	income = (): void => this.payment('income');
	transfer = (previous?: Transfer, draft?: Parameters<FormContext['transfer']>[1]): void =>
		this.open(createTransferModal(this, previous, draft));
	repayCreditCard = (accountId: string): void => this.transfer(undefined, { to: accountId });
	edit = (entry: Entry): void => {
		if (entry.type === 'transfer') this.transfer(entry);
		else this.payment(entry.type, entry);
	};
	remove = (entry: Entry): void => this.open(createRemovalModal(this, entry));
	dashboard = (): void => { void this.openView(budgetViewType); };
	sidebar = (): void => { void this.openView(sidebarViewType); };
	openAnalytics = (): void => { void this.openView(analyticsViewType); };
	addSnapshot = (accountId?: string): void => this.open(createSnapshotModal(this, accountId));
	addGoal = (goal?: Goal): void => this.open(createGoalModal(this, goal));

	private open(modal: EntryModal): void {
		if (!this.settings.dataRoot) { this.chooseDataRoot(() => this.open(modal)); return; }
		this.showModal(modal);
	}

	private showModal(modal: EntryModal | DataFolderModal): void {
		if (this.disposed) return;
		this.currentModal?.dismiss();
		this.currentModal = modal;
		modal.open();
	}

	private async openView(type: string): Promise<void> {
		if (!this.settings.dataRoot) { this.chooseDataRoot(() => { void this.openView(type); }); return; }
		const workspace = this.app.workspace;
		try {
			if (type === sidebarViewType) {
				await workspace.ensureSideLeaf(type, 'right', { reveal: true });
				return;
			}
			const existing = workspace.getLeavesOfType(type)[0];
			const leaf = existing ?? workspace.getLeaf('tab');
			if (!existing) await leaf.setViewState({ type, active: true });
			await workspace.revealLeaf(leaf);
		} catch (error) {
			new Notice(error instanceof Error ? error.message : 'Не удалось открыть представление бюджета.');
		}
	}
}
