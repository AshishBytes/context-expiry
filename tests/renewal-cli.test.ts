import { test, TestContext } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { planRenewal } from '../src/expiry/core';
import { applyRenewal } from '../src/expiry/renew';
import { loadConfig } from '../src/config';
const CLI = path.join(__dirname, '../src/index.js');
const expired =
  '<!-- context-expiry: 2027-01-10; id: migration; owner: Team; reason: old API -->\r\nUse legacy API.\r\n';
const soon = '<!-- context-expiry: 2027-01-20 -->\nUse old API.';
function fixture(t: TestContext) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'context-expiry-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return {
    root,
    write: (name: string, content: string | Buffer) => {
      const p = path.join(root, name);
      fs.mkdirSync(path.dirname(p), { recursive: true });
      fs.writeFileSync(p, content);
    },
    read: (name: string) => fs.readFileSync(path.join(root, name), 'utf8'),
  };
}
function cli(root: string, ...args: string[]) {
  const r = spawnSync(process.execPath, [CLI, root, '--today', '2027-01-15', ...args], { encoding: 'utf8' });
  assert.ifError(r.error);
  return r;
}
test('expired marker fails with line numbers and structured report', t => {
  const f = fixture(t);
  f.write('AGENTS.md', expired);
  const r = cli(f.root, '--format', 'json');
  assert.equal(r.status, 1);
  assert.equal(r.stderr, '');
  const out = JSON.parse(r.stdout);
  assert.equal(out.expiryInventory.summary.expired, 1);
  assert.equal(out.issues[0].line, 1);
  assert.equal(out.issues[0].expiry.instructionLine, 2);
});
test('warning only passes ordinarily; fails in strict mode', t => {
  const f = fixture(t);
  f.write('AGENTS.md', soon);
  assert.equal(cli(f.root).status, 0);
  assert.equal(cli(f.root, '--strict').status, 1);
  assert.equal(cli(f.root, '--warning-days', '1', '--strict').status, 0);
});
test('configures custom files, warning days and explicit config path', t => {
  const f = fixture(t);
  f.write('custom.md', soon);
  f.write('settings.json', JSON.stringify({ files: ['./custom.md', 'custom.md'], warningDays: 10 }));
  const r = cli(f.root, '--config', 'settings.json', '--format', 'json');
  assert.equal(r.status, 0);
  const out = JSON.parse(r.stdout);
  assert.equal(out.summary.filesScanned, 1);
  assert.equal(out.expiryInventory.summary.expiring, 1);
});
test('empty repository is distinct from active annotations', t => {
  const f = fixture(t);
  const out = JSON.parse(cli(f.root, '--format', 'json').stdout);
  assert.equal(out.summary.filesScanned, 0);
  assert.equal(out.expiryInventory.summary.annotatedInstructions, 0);
});
test('validation errors return code 2', t => {
  const f = fixture(t);
  for (const args of [
    ['--warning-days', '-1'],
    ['--warning-days', '2.5'],
    ['--today', 'bad'],
    ['--format', 'xml'],
    ['--apply-renewal'],
    ['--renew', 'migration'],
    ['--until', '2027-02-01'],
    ['--config', '../x'],
  ]) {
    assert.equal(cli(f.root, ...args).status, 2, args.join(' '));
  }
});
test('invalid config values fail instead of silently skipping', t => {
  const f = fixture(t);
  for (const bad of [
    { files: [] },
    { files: ['../outside.md'] },
    { warningDays: 1.5 },
    { warningDays: '7' },
    { xyz: 1 },
  ]) {
    f.write('.context-expiry.json', JSON.stringify(bad));
    assert.throws(() => loadConfig(f.root));
  }
  f.write('.context-expiry.json', 'bad json');
  assert.equal(cli(f.root).status, 2);
});
test('renewal preview does not write and still reports original errors', t => {
  const f = fixture(t);
  f.write('AGENTS.md', expired);
  const result = cli(f.root, '--renew', 'migration', '--until', '2027-02-01', '--format', 'json');
  assert.equal(result.status, 1);
  assert.equal(f.read('AGENTS.md'), expired);
  const out = JSON.parse(result.stdout);
  assert.equal(out.renewal.mode, 'preview');
  assert.equal(out.renewal.previous, '2027-01-10');
  assert.equal(out.expiryInventory.summary.expired, 1);
});
test('explicit renewal writes date only and re-scans', t => {
  const f = fixture(t);
  f.write('AGENTS.md', expired);
  const result = cli(f.root, '--renew', 'migration', '--until', '2027-02-01', '--apply-renewal', '--format', 'json');
  assert.equal(result.status, 0);
  assert.equal(f.read('AGENTS.md'), expired.replace('2027-01-10', '2027-02-01'));
  const out = JSON.parse(result.stdout);
  assert.equal(out.expiryInventory.summary.active, 1);
  assert.equal(out.renewal.mode, 'applied');
});
test('renewal refuses changed file and preserves unrelated contents', t => {
  const f = fixture(t);
  f.write('AGENTS.md', expired);
  const plan = planRenewal([{ name: 'AGENTS.md', content: expired }], 'migration', '2027-02-01', {
    today: '2027-01-15',
  });
  f.write('AGENTS.md', expired + 'changed');
  assert.throws(() => applyRenewal(f.root, plan), /changed/);
  assert.equal(f.read('AGENTS.md'), expired + 'changed');
});
test('malformed UTF-8 fails; a symlinked instruction is renewed in its target, never replaced', t => {
  const f = fixture(t);
  f.write('AGENTS.md', Buffer.from([255]));
  assert.equal(cli(f.root).status, 2);
  fs.unlinkSync(path.join(f.root, 'AGENTS.md'));
  f.write('other.md', expired);
  try {
    fs.symlinkSync(path.join(f.root, 'other.md'), path.join(f.root, 'AGENTS.md'));
  } catch {
    t.skip('symlinks unavailable');
    return;
  }
  const scan = cli(f.root);
  assert.equal(scan.status, 1);
  assert.match(scan.stdout, /other\.md:1/);
  assert.equal(f.read('other.md'), expired);
  assert.equal(cli(f.root, '--renew', 'migration', '--until', '2027-02-01', '--apply-renewal').status, 0);
  assert.ok(fs.lstatSync(path.join(f.root, 'AGENTS.md')).isSymbolicLink());
  assert.match(f.read('other.md'), /context-expiry: 2027-02-01/);
});
test('atomic replacement preserves mode and does not rewrite hardlink sibling', t => {
  const f = fixture(t);
  f.write('AGENTS.md', expired);
  const target = path.join(f.root, 'AGENTS.md');
  const sibling = path.join(f.root, 'other.md');
  fs.chmodSync(target, 0o640);
  try {
    fs.linkSync(target, sibling);
  } catch {
    t.skip('hardlinks unavailable');
    return;
  }
  const result = cli(f.root, '--renew', 'migration', '--until', '2027-02-01', '--apply-renewal');
  assert.equal(result.status, 0);
  assert.equal(f.read('other.md'), expired);
  if (process.platform !== 'win32') assert.equal(fs.statSync(target).mode & 0o777, 0o640);
});
test('default scan is read-only on expired and malformed markers', t => {
  const f = fixture(t);
  const text = expired + '<!-- context-expiry: invalid -->\nnot date';
  f.write('AGENTS.md', text);
  assert.equal(cli(f.root).status, 1);
  assert.equal(f.read('AGENTS.md'), text);
});
