import { Plugin } from 'obsidian';
import { registerFinanceCommands } from './commands';

export default class FinancialPlanningPlugin extends Plugin {
	async onload(): Promise<void> {
		await registerFinanceCommands(this);
	}
}
