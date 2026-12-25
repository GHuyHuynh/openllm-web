#!/usr/bin/env bun
// Check ChatSaving.tla with TLC, and check that it still describes the code.
// Usage and how to read the output: ../SKILL.md.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SKILL = path.resolve(
  path.dirname(fs.realpathSync(fileURLToPath(import.meta.url))),
  '..'
);
const ROOT = path.resolve(SKILL, '../../..');
const CACHE = path.join(ROOT, 'node_modules/.cache/verify-chat-saving');
const JAR = path.join(CACHE, 'tla2tools.jar');
const JAR_URL =
  'https://github.com/tlaplus/tlaplus/releases/download/v1.7.4/tla2tools.jar';
const JAR_SHA256 =
  '936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88';
const JAVA_IMAGE =
  'eclipse-temurin:21-jre-alpine@sha256:5d7689f47d670aca766b9503a70bccc2d73b4eb9221ae8f714ae958313c4ce70';

const INVARIANTS = [
  'ScreenMatchesStore',
  'EditLosesNothing',
  'DeletedChatStaysDeleted',
];
const base = {
  MaxSends: 2,
  MaxEdits: 0,
  MaxDeletes: 1,
  MaxVisits: 1,
  SaveCanFail: false,
  OtherTab: false,
  TabCanClose: false,
  Variant: [],
};
const everyFix = [
  'fix-atomic-edit',
  'fix-report-after-stop',
  'fix-refuse-deleted-chat',
];
const everyFault = { SaveCanFail: true, OtherTab: true, TabCanClose: true };

/**
 * expect 'pass': every promise holds.
 * expect 'bug': a known bug in the current code; the named promise fails.
 * expect 'break': the code with one guard removed; the named promise fails.
 */
const RUNS = [
  {
    name: 'current-delete',
    expect: 'pass',
    about: 'Send, stop and delete. Storage works, no edits.',
    set: { MaxSends: 3, MaxVisits: 0 },
  },
  {
    name: 'current-reopen',
    expect: 'pass',
    about: 'Send, stop, leave and reopen. Storage works, no edits.',
    set: { MaxSends: 3, MaxDeletes: 0, MaxVisits: 2 },
  },
  {
    name: 'all-bugs-fixed',
    expect: 'pass',
    about: 'Edits, refused writes, other tabs and closing, with every fix in.',
    set: { MaxEdits: 1, ...everyFault, Variant: everyFix },
  },
  {
    name: 'edit-while-sending',
    expect: 'bug',
    fails: 'EditLosesNothing',
    about: 'A message sent while an edit is being prepared.',
    set: { MaxEdits: 1, MaxDeletes: 0, MaxVisits: 0 },
  },
  {
    name: 'edit-refused-write',
    expect: 'bug',
    fails: 'EditLosesNothing',
    about: 'Storage refuses the edited message.',
    set: { MaxSends: 1, MaxEdits: 1, MaxDeletes: 0, SaveCanFail: true },
  },
  {
    name: 'edit-tab-closes',
    expect: 'bug',
    fails: 'EditLosesNothing',
    about: 'The tab closes in the middle of an edit.',
    set: { MaxSends: 1, MaxEdits: 1, MaxDeletes: 0, TabCanClose: true },
  },
  {
    name: 'edit-deleted-chat',
    expect: 'bug',
    fails: 'DeletedChatStaysDeleted',
    about: 'The chat is deleted in the middle of an edit.',
    set: { MaxSends: 1, MaxEdits: 1 },
  },
  {
    name: 'stop-refused-write',
    expect: 'bug',
    fails: 'ScreenMatchesStore',
    about: 'Storage refuses a reply that the user stopped.',
    set: { MaxSends: 1, MaxDeletes: 0, SaveCanFail: true },
  },
  {
    name: 'reopen-deleted-chat',
    expect: 'bug',
    fails: 'ScreenMatchesStore',
    about: 'Going back to a chat deleted during a request, and sending.',
    set: {},
  },
  {
    name: 'other-tab-deleted-chat',
    expect: 'bug',
    fails: 'ScreenMatchesStore',
    about: 'Sending to an open chat that another tab deleted.',
    set: { OtherTab: true, MaxVisits: 0 },
  },
  {
    name: 'break-stop-ignores-saving',
    expect: 'break',
    fails: 'ScreenMatchesStore',
    about: 'stop() without its `!request.saving` check.',
    set: {
      SaveCanFail: true,
      Variant: [...everyFix, 'stop-ignores-saving'],
    },
  },
  {
    name: 'break-finish-any-request',
    expect: 'break',
    fails: 'ScreenMatchesStore',
    about: 'finish() without its `this.request !== request` check.',
    set: { MaxSends: 3, Variant: ['finish-any-request'] },
  },
  {
    name: 'break-reply-ignores-stop',
    expect: 'break',
    fails: 'ScreenMatchesStore',
    about: 'The read loop without its `signal.aborted` check.',
    set: { Variant: ['reply-ignores-stop'] },
  },
  {
    name: 'break-save-without-chat-check',
    expect: 'break',
    fails: 'DeletedChatStaysDeleted',
    about: 'saveMessages() without its check that the chat exists.',
    set: { Variant: ['save-without-chat-check'] },
  },
];

/** Each model step, in the words of the code. */
const STEPS = {
  UserSends: 'The user sends a message; saveUserMessage() starts.',
  UserMessageSaveReturns: 'saveUserMessage() returns or throws.',
  ReplyTextArrives: 'Reply text arrives and is shown.',
  StoppedBeforeReply: 'The stopped request ends without a reply.',
  ReplyEnds: 'The reply ends; saveMessages() starts.',
  ReplySaveReturns: 'saveMessages() for the reply returns or throws.',
  ReplyFails: 'The model fails; an error message is shown.',
  ErrorSaveReturns: 'saveMessages() for the error message returns.',
  WatchSeesChatDeleted: 'chatWatch sees the chat is gone and aborts.',
  UserStops: 'The user presses Stop.',
  UserEdits: 'The user submits an edit; getMessageById() starts.',
  EditListsMessages: 'The edit lists the messages it will delete.',
  EditDeletesMessages: 'The edit deletes the old message and all after it.',
  EditSends: 'The edit calls sendMessage() with the new text.',
  UserEditsAtomically: 'The user submits an edit; one transaction replaces it.',
  UserDeletesChat: 'The user deletes the chat.',
  UserLeavesPage: 'The user leaves the chat page.',
  UserOpensPage: 'The user opens the chat page; loadChat() starts.',
  PageReadsMessages: 'loadChat() reads the messages.',
  PageShowsChat: 'The page shows the chat.',
  TabCloses: 'The tab closes.',
};

function fail(message) {
  console.error(`ERROR ${message}`);
  process.exit(2);
}

// --- Does the model still describe the code? ---------------------------------

function git(...args) {
  const r = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' });
  return r.status === 0 ? r.stdout : null;
}

/** The text of each named declaration, without comments or formatting. */
async function declarations(api, is, file, text) {
  const { sourceFile: source } = await api.createSourceFile(
    path.join(ROOT, file),
    text
  );
  const nodes = new Map();
  const visit = node => {
    const named =
      is.isFunctionDeclaration(node) ||
      is.isVariableDeclaration(node) ||
      is.isMethodDeclaration(node);
    const name = named && node.name?.getText(source);
    if (name && !nodes.has(name)) nodes.set(name, node);
    node.forEachChild(visit);
  };
  visit(source);
  const found = new Map();
  for (const [name, node] of nodes) {
    const printed = await api.printer.printNode(node);
    found.set(name, printed.replace(/\s+/g, ' '));
  }
  return found;
}

/** Problems that mean the model needs another look, one line each. */
async function staleness() {
  // The sync API needs Node; the async one also runs on Bun.
  const { API } = await import('typescript/async');
  const is = await import('typescript/ast/is');
  const skill = fs.readFileSync(path.join(SKILL, 'SKILL.md'), 'utf8');
  const sync = skill.match(/^Sync commit: `([0-9a-f]{40})`$/m)?.[1];
  if (!sync) fail('SKILL.md has no "Sync commit: `<full hash>`" line');
  if (git('cat-file', '-e', `${sync}^{commit}`) === null)
    fail(`sync commit ${sync} is not in this clone; run git fetch --unshallow`);

  const covered = [
    ...skill.matchAll(/^\| `(src\/[^`]+)`\s*\| ((?:`[^`]+`(?:, )?)+)\s*\|/gm),
  ].map(([, file, names]) => ({
    file,
    names: [...names.matchAll(/`([^`]+)`/g)].map(m => m[1]),
  }));
  if (!covered.length) fail('SKILL.md has no coverage table');

  const api = new API({ cwd: ROOT });
  const problems = [];
  for (const { file, names } of covered) {
    const full = path.join(ROOT, file);
    const now = await declarations(
      api,
      is,
      file,
      fs.existsSync(full) ? fs.readFileSync(full, 'utf8') : ''
    );
    const then = await declarations(
      api,
      is,
      file,
      git('show', `${sync}:${file}`) ?? ''
    );
    for (const name of names) {
      if (!then.has(name))
        problems.push(`${file}: no \`${name}\` at the sync commit`);
      else if (!now.has(name)) problems.push(`${file}: \`${name}\` is gone`);
      else if (now.get(name) !== then.get(name))
        problems.push(`${file}: \`${name}\` changed`);
    }
  }

  await api.close();

  // New code that touches what the model guards.
  const touches =
    /\bdb\.(chat|message)\b|\bgetChatSession\(|\b(saveUserMessage|saveMessages|deleteChatById|deleteTrailingMessages|deleteMessagesByChatIdAfterTimestamp|deleteAllUserData)\(/;
  const known = new Set([
    ...covered.map(c => c.file),
    'src/actions/actions.ts', // thin wrappers around queries.ts
    'src/services/user-service.ts', // deleteUserAndReinitialize has no caller
  ]);
  const files = fs
    .readdirSync(path.join(ROOT, 'src'), { recursive: true })
    .map(f => path.posix.join('src', String(f)))
    .filter(f => /\.tsx?$/.test(f) && !known.has(f));
  for (const file of files)
    if (touches.test(fs.readFileSync(path.join(ROOT, file), 'utf8')))
      problems.push(`${file}: new code that touches saved chats or sessions`);
  return { sync, problems };
}

// --- Run TLC -----------------------------------------------------------------

async function prepareTlc() {
  fs.mkdirSync(CACHE, { recursive: true });
  const hash = file =>
    createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  if (!fs.existsSync(JAR) || hash(JAR) !== JAR_SHA256) {
    console.log('Downloading TLC 1.7.4 ...');
    const response = await fetch(JAR_URL);
    if (!response.ok) fail(`TLC download: HTTP ${response.status}`);
    fs.writeFileSync(JAR, Buffer.from(await response.arrayBuffer()));
    if (hash(JAR) !== JAR_SHA256) fail('TLC download has the wrong checksum');
  }
  const java = spawnSync('java', ['-version'], { encoding: 'utf8' });
  const version = Number(java.stderr?.match(/version "(\d+)/)?.[1]);
  if (version >= 11) return 'java';
  if (spawnSync('docker', ['info']).status === 0) return 'docker';
  return fail('needs Java 11 or later on PATH, or a running Docker');
}

function config(run) {
  const value = v =>
    Array.isArray(v)
      ? `{${v.map(x => `"${x}"`).join(', ')}}`
      : String(v).toUpperCase();
  const constants = Object.entries({ ...base, ...run.set });
  return [
    'SPECIFICATION Spec',
    'CONSTANTS',
    ...constants.map(([k, v]) => `  ${k} = ${value(v)}`),
    // A known bug or a break is shown on the promise that it breaks.
    ...(run.fails ? [run.fails] : INVARIANTS).map(i => `INVARIANT ${i}`),
    '',
  ].join('\n');
}

function tlc(runtime, run) {
  const dir = path.join(CACHE, run.name);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(
    path.join(SKILL, 'ChatSaving.tla'),
    path.join(dir, 'ChatSaving.tla')
  );
  fs.writeFileSync(path.join(dir, 'ChatSaving.cfg'), config(run));
  // One worker gives the shortest counterexample, and the same one each time.
  const workers = run.expect === 'pass' ? '2' : '1';
  // prettier-ignore
  const args = ['-XX:+UseParallelGC', '-Xmx1g', '-cp', runtime === 'java' ? JAR : '/tlc.jar',
    'tlc2.TLC', '-deadlock', '-workers', workers, 'ChatSaving'];
  // prettier-ignore
  const [command, all] = runtime === 'java' ? ['java', args] : ['docker', [
    'run', '--rm', '--network', 'none', '--user', `${process.getuid()}:${process.getgid()}`,
    '-v', `${JAR}:/tlc.jar:ro`, '-v', `${dir}:/work`, '-w', '/work', JAVA_IMAGE, 'java', ...args]];
  const start = Date.now();
  return new Promise(resolve => {
    const child = spawn(command, all, { cwd: dir });
    let output = '';
    child.stdout.on('data', d => (output += d));
    child.stderr.on('data', d => (output += d));
    child.on('close', () => {
      fs.writeFileSync(path.join(dir, 'tlc.log'), output);
      resolve({
        passed: output.includes('No error has been found'),
        violated: output.match(/Invariant (\w+) is violated/)?.[1],
        states: output.match(/([\d,]+) distinct states found/g)?.at(-1),
        seconds: Math.round((Date.now() - start) / 1000),
        output,
      });
    });
  });
}

// --- Report ------------------------------------------------------------------

/** One line per step: what happened, then what is on screen and in storage. */
function story(output) {
  const label = text =>
    text
      .replace(/\s+/g, ' ')
      .replace(
        /\[id \|-> (\d+), kind \|-> "(\w+)", text \|-> (\d+)\]/g,
        (_, id, kind, by) =>
          kind === 'user' && id !== by
            ? `message ${id} (edited)`
            : `${kind === 'user' ? 'message' : kind} ${id}`
      );
  const list = text =>
    [...text.matchAll(/(?:message|reply|error) \d+(?: \(edited\))?/g)]
      .map(m => m[0])
      .join(', ') || 'empty';
  const states = output.split(/^State \d+: /m).slice(2);
  return states.map((state, i) => {
    const action = state.match(/^<(\w+)/)?.[1];
    const field = name =>
      label(
        state.match(
          new RegExp(`/\\\\ ${name} = ([\\s\\S]*?)(?=\\n/\\\\ |\\n\\n|$)`)
        )?.[1] ?? ''
      );
    const snapshot = field('snapshot');
    const screen = snapshot.startsWith('<<>>') ? field('initial') : snapshot;
    return [
      `     ${i + 1}. ${STEPS[action] ?? action}`,
      `        screen: ${list(screen)} | saved: ${list(field('store'))}`,
    ].join('\n');
  });
}

const only = process.argv.slice(2);
const unknown = only.filter(n => !RUNS.some(r => r.name === n));
if (unknown.length)
  fail(`no run named ${unknown}. Runs: ${RUNS.map(r => r.name).join(', ')}`);
const runs = RUNS.filter(r => !only.length || only.includes(r.name));

const { sync, problems } = await staleness();
const runtime = await prepareTlc();
let unexpected = 0;
const pending = runs.map(run => ({ run }));
// The slow runs go first, so that none is left running alone at the end.
const queue = pending.toSorted(
  (a, b) => (b.run.expect === 'pass') - (a.run.expect === 'pass')
);
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let job = queue.shift(); job; job = queue.shift())
      job.result = await tlc(runtime, job.run);
  })
);

for (const { run, result } of pending) {
  const { passed, violated, states, seconds, output } = result;
  const asExpected = run.fails ? violated === run.fails : passed;
  if (!asExpected) unexpected++;
  let verdict;
  if (!passed && !violated) verdict = 'ERROR     TLC did not finish';
  else if (asExpected)
    verdict = { pass: 'PASS     ', bug: 'KNOWN BUG', break: 'CAUGHT   ' }[
      run.expect
    ];
  else if (violated) verdict = 'FAIL     ';
  else verdict = run.expect === 'bug' ? 'NOT FOUND' : 'MISSED   ';
  console.log(`${verdict} ${run.name}: ${run.about}`);
  if (passed) console.log(`     ${states} in ${seconds} s`);
  if (violated) console.log(`     breaks ${violated}`);
  if (violated && (run.expect !== 'break' || only.length))
    console.log(story(output).join('\n'));
  if (!passed && !violated)
    console.log(output.split('\n').slice(-25).join('\n'));
}

console.log(`\nModel, config and full log of each run: ${CACHE}/<run>/`);
if (problems.length) {
  console.log(
    `\nSTALE: the model describes ${sync.slice(0, 7)}, and covered code is different now:`
  );
  for (const p of problems) console.log(`  - ${p}`);
  console.log(
    'Until you update the model, the results above are about the old code (SKILL.md, "After a change").'
  );
} else console.log(`\nIN SYNC with ${sync.slice(0, 7)}.`);
if (unexpected) console.log(`${unexpected} run(s) did not end as recorded.`);
process.exitCode = unexpected ? 1 : problems.length ? 3 : 0;
