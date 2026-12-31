import { ItemView, type WorkspaceLeaf } from 'obsidian';
import { FinanceSurface, type SurfaceContext } from './finance-surface';

export const budgetViewType = 'financial-planning-budget';
export const sidebarViewType = 'financial-planning-sidebar';

export class BudgetView extends ItemView {
	private surface?: FinanceSurface;

	constructor(leaf: WorkspaceLeaf, private readonly mode: 'dashboard' | 'sidebar', private readonly context: SurfaceContext) {
		super(leaf);
	}

	getViewType(): string {
		return this.mode === 'dashboard' ? budgetViewType : sidebarViewType;
	}

	getDisplayText(): string {
		return 'Бюджет';
	}

	getIcon(): string {
		return 'wallet';
	}

	protected onOpen(): Promise<void> {
		this.contentEl.addClass('fp-view');
		if (this.mode === 'sidebar') this.contentEl.addClass('fp-sidebar-view');
		this.surface = this.addChild(new FinanceSurface(this.contentEl, this.mode, this.context));
		return Promise.resolve();
	}

	protected onClose(): Promise<void> {
		if (this.surface) this.removeChild(this.surface);
		this.surface = undefined;
		return Promise.resolve();
	}
}
