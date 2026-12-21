// Regression tests for bugs found in the v0.1.0 code review.
import { test, TestContext } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { defaults, loadConfig } from '../src/config';
import { checkDeadPaths } from '../src/rules/dead-paths';
import { checkDeadScripts } from '../src/rules/dead-scripts';
import { discoverAll } from '../src/repository';
import { visibleLines, inlineSpans } from '../src/markdown';
import { scanExpiry } from '../src/expiry/core';

const CLI = path.join(__dirname, '../src/index.js');
const BOM = '\uFEFF';

function fixture(t: TestContext) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'context-expiry-regress-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const write = (name: string, data: string) => {
    const target = path.join(root, name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, data);
  };
  return { root, write };
}
const cli = (root: string, ...args: string[]) =>
  spawnSync(process.execPath, [CLI, root, '--today', '2027-01-15', ...args], { encoding: 'utf8' });
const one = (content: string) => [{ name: 'AGENTS.md', content }];

test('package.json and config saved with a UTF-8 BOM are parsed', t => {
  const f = fixture(t);
  f.write('package.json', BOM + JSON.stringify({ scripts: { build: 'tsc' } }));
  f.write('.context-expiry.json', BOM + JSON.stringify({ maxTokens: 123 }));
  assert.equal(loadConfig(f.root).maxTokens, 123);
  const issues = checkDeadScripts(one('Run `npm run build` and `npm run nope`.'), f.root, defaults());
  assert.deepEqual(
    issues.map(i => i.message.match(/'([^']+)'/)![1]),
    ['nope'],
  );
});

test('`<!--` inside inline code does not hide the rest of the file', t => {
  const f = fixture(t);
  const content = 'HTML comments start with `<!--` in Markdown.\n\nRead `src/missing.ts`.\n';
  assert.deepEqual(
    inlineSpans(content).map(s => s.value),
    ['<!--', 'src/missing.ts'],
  );
  assert.equal(checkDeadPaths(one(content), f.root).length, 1);
});

test('an unterminated `<!--` inside a fenced block does not hide later lines', t => {
  const f = fixture(t);
  const content = '```html\n<!-- start\n```\n\nRead `src/missing.ts`.\n';
  assert.equal(checkDeadPaths(one(content), f.root).length, 1);
});

test('real HTML comments, including multi-line ones, are still ignored', () => {
  const content = 'Before\n<!-- hidden `src/a.ts`\nstill hidden -->\nAfter `src/b.ts` <!-- x --> tail\n';
  assert.deepEqual(
    visibleLines(content).map(l => l.text.trim()),
    ['Before', 'After `src/b.ts`            tail'],
  );
  assert.deepEqual(
    inlineSpans(content).map(s => s.value),
    ['src/b.ts'],
  );
});

test('a BOM before a fence on line 1 still opens the fence', () => {
  const fenced = BOM + '```\nRun `npm run fake`\n<!-- context-expiry: 2020-01-01 -->\nExample.\n```\n';
  assert.deepEqual(visibleLines(fenced), []);
  assert.equal(scanExpiry(one(fenced), { today: '2027-01-15' }).records.length, 0);
});

test('BOM handling keeps fix offsets source-relative', () => {
  const content = BOM + 'See `src/old.ts`.\n';
  const [span] = inlineSpans(content);
  assert.equal(content.slice(span.start, span.start + span.value.length), 'src/old.ts');
});

function canSymlink(root: string): boolean {
  try {
    fs.symlinkSync('x', path.join(root, '.probe'));
    fs.unlinkSync(path.join(root, '.probe'));
    return true;
  } catch {
    return false;
  }
}

test('CLAUDE.md symlinked to AGENTS.md is scanned once, without duplicate-id errors', t => {
  const f = fixture(t);
  if (!canSymlink(f.root)) {
    t.skip('symlinks unavailable');
    return;
  }
  f.write('AGENTS.md', 'Use npm.\n\n<!-- context-expiry: 2027-01-10; id: legacy -->\nOld rule.\n');
  fs.symlinkSync('AGENTS.md', path.join(f.root, 'CLAUDE.md'));
  const found = discoverAll(f.root, defaults().files);
  assert.deepEqual(
    found.files.map(x => x.name),
    ['AGENTS.md'],
  );
  assert.equal(found.skipped[0].name, 'CLAUDE.md');
  const r = cli(f.root, '--format', 'json');
  assert.equal(r.status, 1);
  const report = JSON.parse(r.stdout);
  assert.deepEqual(
    report.issues.map((i: { rule: string; file: string }) => `${i.rule} ${i.file}`),
    ['context-expiry AGENTS.md'],
  );
  assert.equal(report.skippedFiles[0].name, 'CLAUDE.md');
});

test('a symlink pointing outside the repository is skipped, not read', t => {
  const f = fixture(t);
  if (!canSymlink(f.root)) {
    t.skip('symlinks unavailable');
    return;
  }
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'context-expiry-outside-'));
  t.after(() => fs.rmSync(outside, { recursive: true, force: true }));
  fs.writeFileSync(path.join(outside, 'secret.md'), 'Use `src/missing.ts`.');
  fs.symlinkSync(path.join(outside, 'secret.md'), path.join(f.root, 'AGENTS.md'));
  const found = discoverAll(f.root, defaults().files);
  assert.deepEqual(found.files, []);
  assert.match(found.skipped[0].reason, /outside the repository/);
  const r = cli(f.root);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /Note: AGENTS\.md skipped/);
});

test('marker parsing stays linear on a huge line with no closing -->', () => {
  // A lazy `(.*?)\s*-->` regex took ~1.3s at 40k characters and grew quadratically.
  const content = '<!-- context-expiry: 2027-01-01' + ' '.repeat(1_000_000) + 'x';
  const started = Date.now();
  const report = scanExpiry(one(content), { today: '2027-01-15' });
  assert.ok(Date.now() - started < 1000, `took ${Date.now() - started}ms`);
  assert.match(report.issues[0].message, /Malformed marker/);
});

test('marker parsing keeps exact date offsets and rejects trailing text', () => {
  const content = 'Intro\n  <!--   context-expiry:   2027-01-10 ; id: a ;owner: team   -->  \nRule.\n';
  const [record] = scanExpiry(one(content), { today: '2027-01-01' }).records;
  assert.equal(content.slice(record.dateStart, record.dateEnd), '2027-01-10');
  assert.equal(record.owner, 'team');
  const trailing = scanExpiry(one('<!-- context-expiry: 2027-01-10 --> extra\nRule.'), { today: '2027-01-01' });
  assert.match(trailing.issues[0].message, /Malformed marker/);
});
