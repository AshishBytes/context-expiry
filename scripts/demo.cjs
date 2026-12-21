const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'context-expiry-demo-'));
const cli = path.resolve(__dirname, '../dist/src/index.js');
const today = '2027-01-15';
function run(args, expected, score) {
  console.log('\n$ context-expiry . --today ' + today + ' ' + args.join(' '));
  const result = spawnSync(process.execPath, [cli, root, '--today', today, ...args], { encoding: 'utf8' });
  if (result.error) throw result.error;
  process.stdout.write(result.stdout);
  process.stderr.write(result.stderr);
  if (result.status !== expected || !result.stdout.includes('Context Health Score: ' + score + '/100'))
    throw new Error('Unexpected demo result: ' + result.status);
}
try {
  fs.cpSync(path.resolve(__dirname, '../examples/combined-demo'), root, { recursive: true });
  run([], 1, 35);
  run(['--fix-dry-run'], 1, 35);
  run(['--fix'], 1, 65);
  run(['--renew', 'legacy-auth', '--until', '2027-02-01'], 1, 65);
  run(['--renew', 'legacy-auth', '--until', '2027-02-01', '--apply-renewal'], 1, 80);
  // The synthetic fixture intentionally chose npm; this is a human review
  // decision, not an automated conflict resolution feature.
  const f = path.join(root, 'CLAUDE.md');
  const prior = fs.readFileSync(f, 'utf8');
  fs.writeFileSync(f, prior.replace('Use pnpm.', 'Use npm.'));
  console.log('\n[Manual decision in fixture: reconcile CLAUDE.md to the chosen npm convention.]');
  run([], 0, 95);
  run(['--strict'], 1, 95);
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
