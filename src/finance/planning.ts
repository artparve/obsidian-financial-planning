import { getFrontMatterInfo, stringifyYaml, type Vault } from 'obsidian';
import { isCurrency, type Currency } from './money';
import { getProperties, isEntryDate } from './records';

export interface BalanceSnapshot {
	accountId: string;
	date: string;
	currency: Currency;
	amount: number;
}

export interface Goal {
	id: string;
	name: string;
	accounts: string[];
	amount: number;
	currency: Currency;
	deadline: string | null;
}

export interface Planning {
	snapshots: BalanceSnapshot[];
	goals: Goal[];
}

const marker = 'financial-planning-plan';
export const planFile = 'Plan.md';

export async function readPlan(vault: Vault, path: string): Promise<Planning> {
	const file = vault.getFileByPath(path);
	return file ? planFromProperties(getProperties(await vault.cachedRead(file))) : emptyPlan();
}

export async function writePlan(vault: Vault, path: string, update: (plan: Planning) => void): Promise<void> {
	const render = (content?: string): string => {
		const properties = content === undefined ? null : getProperties(content);
		if (content !== undefined && properties?.type !== marker) throw new Error('В папке данных имя Plan.md занято другой заметкой.');
		const plan = planFromProperties(properties);
		update(plan);
		const body = content === undefined ? '\n# Снимки остатков и цели\n' : content.slice(getFrontMatterInfo(content).contentStart);
		return `---\n${stringifyYaml({ ...properties, type: marker, ...plan }).trimEnd()}\n---\n${body}`;
	};
	let file = vault.getFileByPath(path);
	if (!file) {
		try {
			await vault.create(path, render());
			return;
		} catch (error) {
			file = vault.getFileByPath(path);
			if (!file) throw error;
		}
	}
	await vault.process(file, render);
}

export function emptyPlan(): Planning {
	return { snapshots: [], goals: [] };
}

function planFromProperties(properties: Record<string, unknown> | null): Planning {
	if (properties?.type !== marker) return emptyPlan();
	return {
		snapshots: Array.isArray(properties.snapshots) ? properties.snapshots.filter(isSnapshot) : [],
		goals: Array.isArray(properties.goals) ? properties.goals.filter(isGoal) : [],
	};
}

function isSnapshot(value: unknown): value is BalanceSnapshot {
	if (!value || typeof value !== 'object') return false;
	const row = value as Partial<BalanceSnapshot>;
	return typeof row.accountId === 'string' && Boolean(row.accountId) && isEntryDate(row.date)
		&& isCurrency(row.currency) && Number.isSafeInteger(row.amount);
}

function isGoal(value: unknown): value is Goal {
	if (!value || typeof value !== 'object') return false;
	const row = value as Partial<Goal>;
	return typeof row.id === 'string' && Boolean(row.id) && typeof row.name === 'string' && Boolean(row.name)
		&& typeof row.amount === 'number' && Number.isSafeInteger(row.amount) && row.amount > 0 && isCurrency(row.currency)
		&& Array.isArray(row.accounts) && row.accounts.length > 0 && row.accounts.every((item) => typeof item === 'string' && Boolean(item))
		&& (row.deadline === null || isEntryDate(row.deadline));
}
