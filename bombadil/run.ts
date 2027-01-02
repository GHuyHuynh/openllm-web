import { mkdirSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const port = Number(process.env.BOMBADIL_PORT ?? 4391);
const origin = `http://127.0.0.1:${port}/`;
const outputDir = path.join(root, 'bombadil-output');
const trace = path.join(outputDir, 'trace.bin');
const spec = path.join(import.meta.dirname, 'specification.ts');

const passthrough = process.argv.slice(2);
const hasFlag = (flag: string) =>
  passthrough.some(arg => arg === flag || arg.startsWith(`${flag}=`));

const server = Bun.spawn(
  [
    'bunx',
    'vite',
    'preview',
    '--host',
    '127.0.0.1',
    '--port',
    String(port),
    '--strictPort',
    '--bypass-lock',
  ],
  { cwd: root, stdout: 'ignore', stderr: 'inherit' }
);

async function waitForServer() {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) {
      throw new Error(`vite preview exited with code ${server.exitCode}`);
    }
    try {
      if ((await fetch(origin)).ok) return;
    } catch {
      await Bun.sleep(250);
    }
  }
  throw new Error(`vite preview did not answer on ${origin} within 30s`);
}

let exitCode: number;
try {
  await waitForServer();
  mkdirSync(outputDir, { recursive: true });

  const args = [
    'browser',
    'test',
    '--headless',
    '--output-path',
    trace,
    '--output-path-overwrite',
    ...(hasFlag('--time-limit') || hasFlag('--reproduce')
      ? []
      : ['--time-limit', '3m']),
    ...(process.env.CI ? ['--no-sandbox'] : []),
    ...passthrough,
    origin,
    spec,
  ];
  console.warn(`bombadil ${args.join(' ')}`);

  const bombadil = Bun.spawn(['bunx', 'bombadil', ...args], {
    cwd: root,
    stdout: 'inherit',
    stderr: 'inherit',
  });
  exitCode = await bombadil.exited;
} finally {
  server.kill();
  await server.exited;
}

process.exit(exitCode);
