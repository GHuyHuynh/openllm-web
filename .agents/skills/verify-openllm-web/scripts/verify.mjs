#!/usr/bin/env node
// Launch, check, drive and tear down one isolated openllm-web instance.
// Usage is documented in ../SKILL.md. Run with no arguments for a summary.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(
  path.dirname(fs.realpathSync(fileURLToPath(import.meta.url))),
  '../../../..'
);
const RUN = process.env.VERIFY_RUN ?? 'default';
if (!/^[A-Za-z0-9_-]+$/.test(RUN))
  fail('VERIFY_RUN: use letters, digits, - or _');
const PORT = Number(process.env.VERIFY_PORT ?? 5391);
const ID = `${createHash('sha1').update(ROOT).digest('hex').slice(0, 8)}-${RUN}`;
const SESSION = `openllm-verify-${ID}`;
const STATE = path.join(os.tmpdir(), 'openllm-verify', ID);
const EVIDENCE = path.join(os.tmpdir(), 'openllm-verify-evidence', ID);
const INFO = path.join(STATE, 'instance.json');
const LOG = path.join(STATE, 'vite.log');
const PROFILE = path.join(STATE, 'profile');
const READY = '[data-testid=multimodal-input]';

const sleep = ms => new Promise(r => setTimeout(r, ms));

function fail(message) {
  console.error(`FAIL ${message}`);
  process.exit(1);
}

function readInfo() {
  return fs.existsSync(INFO) ? JSON.parse(fs.readFileSync(INFO, 'utf8')) : null;
}

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** True only while the recorded pid is still the Vite server we started. */
function isOurServer(info) {
  if (!info || !alive(info.pid)) return false;
  const ps = spawnSync('ps', ['-o', 'args=', '-p', String(info.pid)], {
    encoding: 'utf8',
  });
  return (
    ps.stdout.includes(path.join(ROOT, 'node_modules/vite')) &&
    ps.stdout.includes(String(info.port))
  );
}

function browser(args, options = {}) {
  return spawnSync('agent-browser', ['--session', SESSION, ...args], {
    encoding: 'utf8',
    ...options,
  });
}

/** Evaluate an expression that resolves to a JSON string; return it parsed. */
function pageJson(expression) {
  const r = browser(['--json', 'eval', '--stdin'], { input: expression });
  try {
    return JSON.parse(JSON.parse(r.stdout).data.result);
  } catch {
    fail(`page eval: ${(r.stdout + r.stderr).trim()}`);
  }
}

const DB_DUMP = `(async () => {
  // Opening a missing database would create it, so look first.
  if (!(await indexedDB.databases()).some(d => d.name === 'openllm-db')) return '{}';
  const db = await new Promise((ok, no) => {
    const q = indexedDB.open('openllm-db');
    q.onsuccess = () => ok(q.result);
    q.onerror = () => no(q.error);
  });
  const out = {};
  for (const s of db.objectStoreNames) {
    out[s] = await new Promise((ok, no) => {
      const q = db.transaction(s).objectStore(s).getAll();
      q.onsuccess = () => ok(q.result);
      q.onerror = () => no(q.error);
    });
  }
  db.close();
  out.message?.sort((a, b) => a.createdAt - b.createdAt);
  return JSON.stringify(out);
})()`;

async function get(url) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    return { status: r.status, text: await r.text() };
  } catch {
    return { status: 0, text: '' };
  }
}

function sourceFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === 'bench' ? [] : sourceFiles(p);
    return /(?<!\.d)\.tsx?$/.test(e.name) ? [p] : [];
  });
}

/**
 * Make Vite finish optimizing dependencies before any browser connects.
 * index.html loads main.tsx with ?v=..., which Vite marks immutable. A browser
 * that loads it during optimization caches dependency URLs that soon return
 * 504, and then shows a blank page that reloading does not fix.
 */
async function warm(base) {
  const urls = sourceFiles(path.join(ROOT, 'src')).map(
    f => `${base}/${path.relative(ROOT, f)}`
  );
  const deadline = Date.now() + 60_000;
  let stable = 0;
  while (Date.now() < deadline) {
    const modules = await Promise.all(urls.map(get));
    const deps = new Set(
      modules.flatMap(
        m => m.text.match(/\/node_modules\/\.vite\/deps\/[^"']+/g) ?? []
      )
    );
    const results = await Promise.all([...deps].map(d => get(base + d)));
    const ok = deps.size > 0 && results.every(r => r.status === 200);
    stable = ok ? stable + 1 : 0;
    if (stable === 3) return;
    await sleep(500);
  }
  throw new Error(`Vite dependencies did not settle; see ${LOG}`);
}

async function launch(flags) {
  const unknown = flags.filter(f => f !== '--webgpu' && f !== '--touch');
  if (unknown.length) fail(`unknown launch flag: ${unknown.join(' ')}`);
  const webgpu = flags.includes('--webgpu');
  const touch = flags.includes('--touch');
  if (readInfo())
    fail('an instance is already recorded; run doctor or cleanup');
  const vite = path.join(ROOT, 'node_modules/vite/bin/vite.js');
  if (!fs.existsSync(vite))
    fail('dependencies missing; run pnpm install --frozen-lockfile');
  if (spawnSync('agent-browser', ['--version']).error)
    fail('agent-browser is not installed');

  fs.mkdirSync(STATE, { recursive: true });
  fs.mkdirSync(EVIDENCE, { recursive: true });

  const log = fs.openSync(LOG, 'w');
  const child = spawn(
    process.execPath,
    [vite, '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'],
    { cwd: ROOT, detached: true, stdio: ['ignore', log, log] }
  );
  child.unref();
  const base = `http://127.0.0.1:${PORT}`;
  const info = { pid: child.pid, port: PORT, base, webgpu, root: ROOT };
  fs.writeFileSync(INFO, JSON.stringify(info, null, 2));

  try {
    const deadline = Date.now() + 20_000;
    // "already in use" contains "ready in", so match the duration too.
    while (!/ready in \d/.test(fs.readFileSync(LOG, 'utf8'))) {
      if (!alive(child.pid))
        throw new Error(fs.readFileSync(LOG, 'utf8').trim());
      if (Date.now() > deadline) throw new Error('Vite did not start in 20 s');
      await sleep(100);
    }
    await warm(base);
    const opened = browser([
      '--profile',
      PROFILE,
      // Headless Chrome reports no mouse, which switches off every hover style.
      // --touch keeps it that way, like a phone.
      ...(touch
        ? []
        : [
            '--args',
            '--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4',
          ]),
      ...(webgpu ? ['--webgpu'] : []),
      'open',
      `${base}/`,
    ]);
    if (opened.status !== 0) throw new Error(opened.stdout + opened.stderr);
    browser(['set', 'viewport', '1280', '800']);
    const ready = browser(['wait', READY, '--timeout', '15000']);
    if (ready.status !== 0)
      throw new Error('the page opened but the chat input never appeared');
  } catch (error) {
    console.error(`FAIL launch: ${error.message}`);
    await cleanup([]);
    process.exit(1);
  }
  console.log(`READY ${base}/ webgpu=${webgpu} touch=${touch}`);
  console.log(`session  ${SESSION}\nevidence ${EVIDENCE}`);
}

async function doctor() {
  const info = readInfo();
  const checks = [];
  const check = (name, ok, detail = '') => {
    checks.push(ok);
    console.log(
      `${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? `: ${detail}` : ''}`
    );
  };
  check('instance recorded', Boolean(info), info ? info.base : 'run launch');
  if (!info) process.exit(1);
  check('server process is ours', isOurServer(info), `pid ${info.pid}`);
  // Vite's dev JSX output embeds absolute paths, which identifies the checkout.
  const app = await get(`${info.base}/src/App.tsx`);
  check(
    'server serves this checkout',
    app.text.includes(`${ROOT}/src/App.tsx`),
    ROOT
  );
  const listed = spawnSync('agent-browser', ['session', 'list'], {
    encoding: 'utf8',
  });
  // Any page command would start a browser, so stop here if there is none.
  const hasBrowser = listed.stdout.includes(SESSION);
  check('browser session exists', hasBrowser, SESSION);
  if (hasBrowser) {
    const page = pageJson(`(async () => JSON.stringify({
      url: location.href,
      rendered: document.getElementById('root')?.childElementCount > 0,
      adapter: Boolean(await navigator.gpu?.requestAdapter()),
    }))()`);
    check(
      'page is on this server',
      page.url.startsWith(info.base + '/'),
      page.url
    );
    check('React rendered', page.rendered);
    check(
      'WebGPU matches launch mode',
      page.adapter === info.webgpu,
      `adapter=${page.adapter}`
    );
  }
  process.exit(checks.every(Boolean) ? 0 : 1);
}

function proof([name]) {
  if (!name || !/^[A-Za-z0-9_/-]+$/.test(name))
    fail('usage: proof <feature>/<step>');
  if (!readInfo()) fail('no instance; run launch');
  const base = path.join(EVIDENCE, name);
  fs.mkdirSync(path.dirname(base), { recursive: true });
  const shot = browser(['screenshot', `${base}.png`]);
  if (shot.status !== 0) fail(shot.stdout + shot.stderr);
  fs.writeFileSync(`${base}.aria.txt`, browser(['snapshot']).stdout);
  const page = pageJson(
    `JSON.stringify({ url: location.href, title: document.title, theme: document.documentElement.className })`
  );
  const state = {
    capturedAt: new Date().toISOString(),
    ...page,
    db: pageJson(DB_DUMP),
  };
  fs.writeFileSync(`${base}.state.json`, JSON.stringify(state, null, 2));
  console.log(`saved ${base}.{png,aria.txt,state.json}`);
}

async function cleanup(flags) {
  if (flags.length) fail(`unknown cleanup flag: ${flags.join(' ')}`);
  const info = readInfo();
  if (!info) return console.log('nothing to clean up');
  browser(['close']);
  if (isOurServer(info)) {
    process.kill(info.pid, 'SIGTERM');
    for (let i = 0; i < 50 && alive(info.pid); i++) await sleep(100);
    if (alive(info.pid))
      fail(`server ${info.pid} ignored SIGTERM; state kept in ${STATE}`);
  }
  fs.rmSync(STATE, {
    recursive: true,
    force: true,
    maxRetries: 5,
    retryDelay: 200,
  });
  console.log(`cleaned up; evidence kept in ${EVIDENCE}`);
}

const [command, ...args] = process.argv.slice(2);
if (command === 'launch') await launch(args);
else if (command === 'doctor') await doctor();
else if (command === 'ab') {
  if (!readInfo()) fail('no instance; run launch');
  process.exit(browser(args, { stdio: 'inherit' }).status ?? 1);
} else if (command === 'db')
  console.log(JSON.stringify(pageJson(DB_DUMP), null, 2));
else if (command === 'proof') proof(args);
else if (command === 'cleanup') await cleanup(args);
else {
  console.error(
    'usage: verify.mjs launch [--webgpu] [--touch] | doctor | ab <agent-browser args> | db | proof <feature>/<step> | cleanup'
  );
  process.exit(2);
}
