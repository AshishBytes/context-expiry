import { test, TestContext } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { defaults, loadConfig } from '../src/config';
import { lint, summarize } from '../src/engine';
import { planFixes } from '../src/fix';
const file = (content: string, name = 'AGENTS.md') => ({ name, content });
const expired = '<!-- context-expiry: 2027-01-10; id: migration; owner: Team; reason: old API -->\nUse the legacy API.';
const soon = '<!-- context-expiry: 2027-01-20 -->\nCheck rollout.';
function fixture(t: TestContext) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'context-expiry-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return { root, write: (f: string, c: string) => fs.writeFileSync(path.join(root, f), c) };
}
const cfg = () => ({ ...defaults(), asOfDate: '2027-01-15' });
test('expired and approaching dates contribute error and warning separately', t => {
  const f = fixture(t);
  const files = [file(expired + '\n' + soon)];
  const issues = lint(files, f.root, cfg());
  assert.deepEqual(
    issues.map(i => i.rule),
    ['context-expiry', 'context-expiry-soon'],
  );
  assert.deepEqual(
    issues.map(i => i.severity),
    ['error', 'warning'],
  );
  assert.equal(issues[0].expiry?.id, 'migration');
  assert.equal(issues[0].expiry?.instructionLine, 2);
  assert.equal(summarize(files, issues).healthScore, 80);
});
test('invalid metadata is an expiry error', t => {
  const f = fixture(t);
  const issues = lint([file('<!-- context-expiry: 2027-02-30 -->\nUse this.')], f.root, cfg());
  assert.equal(issues.length, 1);
  assert.equal(issues[0].expiry?.code, 'invalid');
});
test('configuration warning days, severity and disabled rules are honored', t => {
  const f = fixture(t);
  f.write('.contextlintrc.json', JSON.stringify({ expiryWarningDays: 2, rules: { 'context-expiry': 'warning' } }));
  const c = loadConfig(f.root);
  c.asOfDate = '2027-01-15';
  const issues = lint([file(expired + '\n' + soon)], f.root, c);
  assert.equal(issues.length, 1);
  assert.equal(issues[0].severity, 'warning');
  c.rules['context-expiry'] = 'off';
  assert.equal(lint([file(expired + '\n' + soon)], f.root, c).length, 0);
});
test('invalid expiry config is operational error, date simulation is not persistent config', t => {
  const f = fixture(t);
  for (const opts of [{ expiryWarningDays: -1 }, { expiryWarningDays: 2.5 }, { asOfDate: '2027-01-15' }]) {
    f.write('.contextlintrc.json', JSON.stringify(opts));
    assert.throws(() => loadConfig(f.root));
  }
});
test('general --fix never edits expiresOn or removes expired instruction', t => {
  const f = fixture(t);
  const files = [file(expired)];
  const issues = lint(files, f.root, cfg());
  assert.equal(issues.length, 1);
  assert.deepEqual(planFixes(files, issues), []);
});
test('CLI reports expiry JSON and leaves original instruction unchanged under --fix', t => {
  const f = fixture(t);
  f.write('AGENTS.md', expired);
  const p = spawnSync(
    process.execPath,
    [path.join(__dirname, '../src/index.js'), f.root, '--today', '2027-01-15', '--format', 'json', '--fix'],
    { encoding: 'utf8' },
  );
  assert.equal(p.status, 1);
  const report = JSON.parse(p.stdout);
  assert.equal(report.expiryAsOfDate, '2027-01-15');
  assert.equal(report.summary.healthScore, 85);
  assert.equal(report.fix.changes.length, 0);
  assert.equal(fs.readFileSync(path.join(f.root, 'AGENTS.md'), 'utf8'), expired);
});
test('CLI upcoming warning strict status and invalid date usage', t => {
  const f = fixture(t);
  f.write('AGENTS.md', soon);
  const cli = (...args: string[]) =>
    spawnSync(process.execPath, [path.join(__dirname, '../src/index.js'), f.root, ...args], { encoding: 'utf8' });
  assert.equal(cli('--today', '2027-01-15').status, 0);
  assert.equal(cli('--today', '2027-01-15', '--strict').status, 1);
  assert.equal(cli('--today', '2027-02-30').status, 2);
});
