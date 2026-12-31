import { normalizePath } from 'obsidian';

export function normalizeFolder(value: unknown): string | null {
	if (typeof value !== 'string') return null;
	const path = value.trim();
	if (!path) return '';
	if (/^(?:[/\\]|[a-z]:)|(?:^|[/\\])\.\.(?:[/\\]|$)/i.test(path)) return null;
	const normalized = normalizePath(path);
	return normalized && normalized !== '.' && normalized !== '/' ? normalized : null;
}

export function requireDataFolder(value: string): string {
	const path = normalizeFolder(value);
	if (!path || path.split('/').some((part) => part.startsWith('.') || /[<>:"|?*]/.test(part))) {
		throw new Error('Укажите путь к папке внутри хранилища.');
	}
	return path;
}
