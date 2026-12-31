import { getFrontMatterInfo, stringifyYaml, type Vault } from 'obsidian';
import { categoryKey, categoryPath } from './cashflow';
import { isCurrency, type Currency } from './money';
import { getProperties } from './records';

export interface Limit {
	category: string;
	currency: Currency;
	amount: number;
}

const marker = 'financial-planning-limits';
export const limitsFile = 'Limits.md';

export async function readLimits(vault: Vault, path: string): Promise<Limit[]> {
	const file = vault.getFileByPath(path);
	if (!file) return [];
	return parseLimits(await vault.cachedRead(file));
}

export async function saveLimit(vault: Vault, path: string, limit: Limit): Promise<void> {
	const change = (content?: string): string => {
		const limits = content === undefined ? [] : parseLimits(content);
		const key = categoryKey(categoryPath(limit.category));
		const next = limits.filter((item) => categoryKey(categoryPath(item.category)) !== key || item.currency !== limit.currency);
		if (limit.amount > 0) next.push(limit);
		const body = content === undefined ? '\n# Лимиты по категориям\n' : content.slice(getFrontMatterInfo(content).contentStart);
		return `---\n${stringifyYaml({ type: marker, limits: next }).trimEnd()}\n---\n${body}`;
	};
	let file = vault.getFileByPath(path);
	if (!file) {
		try {
			await vault.create(path, change());
			return;
		} catch (error) {
			file = vault.getFileByPath(path);
			if (!file) throw error;
		}
	}
	await vault.process(file, change);
}

function parseLimits(content: string): Limit[] {
	const properties = getProperties(content);
	if (properties?.type !== marker || !Array.isArray(properties.limits)) {
		throw new Error('В выбранной папке имя Limits.md занято другой заметкой.');
	}
	return properties.limits.filter((row: unknown): row is Limit => {
		if (!row || typeof row !== 'object') return false;
		const item = row as Partial<Limit>;
		return typeof item.category === 'string' && item.category.trim() !== '' && isCurrency(item.currency)
			&& typeof item.amount === 'number' && Number.isSafeInteger(item.amount) && item.amount > 0;
	});
}
