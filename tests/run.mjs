import { spawnSync } from 'node:child_process';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const source = fileURLToPath(new URL('.', import.meta.url));
const output = await mkdtemp(join(tmpdir(), 'financial-planning-tests-'));

try {
	const tests = (await readdir(source)).filter((name) => name.endsWith('.test.ts'));
	if (!tests.length) throw new Error('No tests found.');
	const suite = join(output, 'suite.mjs');
	await build({
		stdin: {
			contents: tests.map((name) => `import ${JSON.stringify(`./${name}`)};`).join('\n'),
			resolveDir: source,
		},
		bundle: true,
		platform: 'node',
		format: 'esm',
		alias: { obsidian: join(source, 'support/obsidian.ts') },
		outfile: suite,
		sourcemap: 'inline',
	});
	const run = spawnSync(process.execPath, ['--enable-source-maps', suite], { stdio: 'inherit' });
	if (run.error) throw run.error;
	process.exitCode = run.status ?? 1;
} finally {
	await rm(output, { recursive: true, force: true });
}
