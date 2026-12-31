import { posix } from 'node:path';

export class TFolder {
	readonly children: (TFile | TFolder)[] = [];
	constructor(readonly path: string, readonly parent: TFolder | null = null) {}
}

export class TFile {
	readonly extension: string;
	readonly stat = { ctime: Date.now() };
	constructor(readonly path: string, readonly parent: TFolder) {
		this.extension = posix.extname(path).slice(1);
	}
}

export function normalizePath(path: string): string {
	return posix.normalize(path.replace(/\\/g, '/')).replace(/\/$/, '');
}

// JSON is a YAML subset. Obsidian supplies the actual YAML parser in production.
export function parseYaml(text: string): unknown {
	return JSON.parse(text) as unknown;
}

export function stringifyYaml(value: unknown): string {
	return JSON.stringify(value);
}

export function getFrontMatterInfo(content: string): { exists: boolean; frontmatter: string; contentStart: number } {
	const end = content.startsWith('---\n') ? content.indexOf('\n---\n', 4) : -1;
	if (end < 0) return { exists: false, frontmatter: '', contentStart: 0 };
	return { exists: true, frontmatter: content.slice(4, end), contentStart: end + '\n---\n'.length };
}

export class MemoryVault {
	private readonly root = new TFolder('/');
	private readonly files = new Map<string, TFolder | TFile>([['/', this.root]]);
	private readonly notes = new Map<TFile, string>();

	getAbstractFileByPath(path: string): TFolder | TFile | null {
		return this.files.get(path) ?? null;
	}

	getFileByPath(path: string): TFile | null {
		const file = this.files.get(path);
		return file instanceof TFile ? file : null;
	}

	createFolder(path: string): Promise<TFolder> {
		return Promise.resolve().then(() => {
			const parent = this.getParent(path);
			const folder = new TFolder(path, parent);
			this.files.set(path, folder);
			parent.children.push(folder);
			return folder;
		});
	}

	create(path: string, text: string): Promise<TFile> {
		return Promise.resolve().then(() => {
			const parent = this.getParent(path);
			const file = new TFile(path, parent);
			this.files.set(path, file);
			this.notes.set(file, text);
			parent.children.push(file);
			return file;
		});
	}

	cachedRead(file: TFile): Promise<string> {
		const text = this.notes.get(file);
		return text === undefined ? Promise.reject(new Error(`Missing note: ${file.path}`)) : Promise.resolve(text);
	}

	async process(file: TFile, update: (text: string) => string): Promise<string> {
		const text = update(await this.cachedRead(file));
		this.notes.set(file, text);
		return text;
	}

	private getParent(path: string): TFolder {
		if (this.files.has(path)) throw new Error(`Already exists: ${path}`);
		const parentPath = posix.dirname(path);
		const parent = this.files.get(parentPath === '.' ? '/' : parentPath);
		if (!(parent instanceof TFolder)) throw new Error(`Missing parent folder: ${path}`);
		return parent;
	}
}
