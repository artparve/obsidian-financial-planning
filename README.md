# Financial planning

Track a personal budget in local Markdown notes. Manage accounts, income, expenses, and transfers, then review cash flow, balances, category limits, and savings goals.

[Русская документация](docs/README.ru.md)

## Getting started

The interface is in Russian. On first launch, search for a folder in your vault or select **Создать папку…**. You can choose a different folder in the plugin settings. Existing notes stay where they are.

1. In the command palette, select **Financial planning: Добавить счёт** to add an account in RUB or USD. You can set an opening balance or leave it at zero.
2. Select **Financial planning: Добавить расход** or use the wallet icon on the ribbon to record an expense. Enter the amount, category, and account. Use a slash for a subcategory, such as `Groceries/Produce`.
3. Select **Financial planning: Открыть бюджет** or use the dashboard icon on the ribbon to open the budget journal. Select **Аналитика** for charts and category limits.

The journal supports date, account, and operation filters, search, editing, and deletion. The budget can also open in the right sidebar.

## Transfers and balances

Record transfers from a RUB account to another RUB account or to a USD account. For RUB to USD, enter the amount sent and the amount received. The form calculates the exchange rate and shows the total debit with any RUB fee. Transfer principal moves between accounts, and any fee counts as an expense.

When adding a credit card, specify its credit limit and opening debt. Its account card shows the current debt and remaining credit separately. To make a repayment, transfer from a regular account to the credit card. USD cards can receive repayments from either a RUB or a USD account. Open **Аналитика → Кредитки** to see credit limits, daily debt, and monthly spending and repayments.

To record an actual balance at the start of a day, open **Аналитика → Остатки → Добавить снимок**. Operations on that day and later are applied to the snapshot. Open **Лимиты и цели** to set recurring monthly category limits or create a savings goal.

## Embed a budget view

Add this code block to a note and open Reading view. Use `summary` for the budget overview, `accounts` for balances, or `operations` for recent entries.

```financial-planning
summary
```

## Privacy and storage

Financial planning works offline. It has no network requests, telemetry, account requirements, or external services. It creates and reads its budget notes within the vault. The selected folder is stored in Obsidian's local plugin settings. Financial records use Markdown and store amounts as integer minor units.

## Manual installation

Use Obsidian 1.7.2 or later. Place `main.js`, `manifest.json`, and `styles.css` from the release in `.obsidian/plugins/financial-planning/` within your vault. Enable **Financial planning** in **Settings → Community plugins**.

## Development

Use Node.js 22 or 24 and npm.

```sh
npm ci
npm test
npm run build
npm run lint
```

The tests cover dates, amounts, budget reports, and Markdown storage through a test vault in memory. Run them with `npm test` without launching Obsidian.

The build produces `main.js` in the repository root. Run `npm run dev` for watch mode. The [Russian development guide](docs/README.ru.md#проверка-в-obsidian) also describes the optional test-vault sync.

## Releasing

If the release requires a newer Obsidian version, update `minAppVersion` in `manifest.json` first. Run `npm version patch`, `npm version minor`, or `npm version major` to update the version files and create a commit and tag. Push the commit and the tag. The tag must match the manifest version exactly, without a `v` prefix.

The [release workflow](.github/workflows/release.yml) builds from the tag, attests `main.js`, `manifest.json`, and `styles.css`, and attaches all three files to a GitHub draft release. If the tag push did not trigger a build, open **Actions → Release Obsidian plugin → Run workflow** and enter the existing tag.

Verify a downloaded release file with the GitHub CLI. For example, run `gh attestation verify main.js --repo artparve/obsidian-financial-planning`.

## License

[BSD Zero Clause License](LICENSE). The project started from the [Obsidian sample plugin](https://github.com/obsidianmd/obsidian-sample-plugin).
