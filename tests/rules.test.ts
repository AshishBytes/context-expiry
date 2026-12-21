import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { checkDeadPaths } from '../src/rules/dead-paths';
import { checkDeadScripts } from '../src/rules/dead-scripts';
import { checkTokenBloat } from '../src/rules/token-bloat';
import { checkConflicts } from '../src/rules/conflicts';

describe('ContextExpiry rules', () => {
  let tmpDir: string;

  before(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'context-expiry-test-'));
    fs.mkdirSync(path.join(tmpDir, 'src'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'src', 'valid.ts'), 'export const x = 1;');
    fs.writeFileSync(
      path.join(tmpDir, 'package.json'),
      JSON.stringify({ scripts: { build: 'tsc', test: 'node --test' } }),
    );
  });

  after(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('detects non-existent file paths', () => {
    const files = [{ name: 'CLAUDE.md', content: 'Check `src/valid.ts` and `src/missing.ts`.' }];
    const issues = checkDeadPaths(files, tmpDir);
    assert.equal(issues.length, 1);
    assert.equal(issues[0].rule, 'dead-paths');
    assert.match(issues[0].message, /src\/missing\.ts/);
  });

  it('detects missing npm scripts in package.json', () => {
    const files = [{ name: 'AGENTS.md', content: 'Run `npm run build` and `npm run test:e2e`.' }];
    const issues = checkDeadScripts(files, tmpDir);
    assert.equal(issues.length, 1);
    assert.equal(issues[0].rule, 'dead-scripts');
    assert.match(issues[0].message, /test:e2e/);
  });

  it('warns when file exceeds 2000 estimated tokens', () => {
    const files = [{ name: '.cursorrules', content: 'a'.repeat(8500) }];
    const issues = checkTokenBloat(files);
    assert.equal(issues.length, 1);
    assert.equal(issues[0].severity, 'warning');
  });

  it('detects conflicting package managers across files', () => {
    const files = [
      { name: 'CLAUDE.md', content: 'Always use pnpm install' },
      { name: '.cursorrules', content: 'Run npm test before committing' },
    ];
    const issues = checkConflicts(files);
    assert.equal(issues.length, 1);
    assert.equal(issues[0].rule, 'conflicting-tools');
  });
});
