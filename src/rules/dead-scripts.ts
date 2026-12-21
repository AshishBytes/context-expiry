import { ContextFile, LintIssue, Config } from '../types';
import { defaults } from '../config';
import { readRepoFile, scopeOf } from '../repository';
import { inlineSpans } from '../markdown';

// Explicit run invocations only; skip complex/chained/workspace commands.
const SCRIPT = /^(?:npm|pnpm|yarn|bun)\s+run\s+([a-zA-Z0-9_:@.-]+)(?:\s+--(?:\s+[\w.-]+)*)?$/;
type Scripts = { path: string; has: (name: string) => boolean };

function loadScripts(root: string, pkgPath: string): Scripts | undefined {
  const raw = readRepoFile(root, pkgPath);
  if (raw === undefined) return;
  let pkg: unknown;
  try {
    pkg = JSON.parse(raw.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error(`Cannot validate scripts: ${pkgPath} contains invalid JSON.`);
  }
  if (!pkg || typeof pkg !== 'object' || Array.isArray(pkg)) throw new Error(`Invalid ${pkgPath}: expected an object.`);
  const scripts = (pkg as { scripts?: unknown }).scripts ?? {};
  if (typeof scripts !== 'object' || scripts === null || Array.isArray(scripts))
    throw new Error(`Invalid ${pkgPath}: scripts must be an object.`);
  return {
    path: pkgPath,
    has: name => Object.hasOwn(scripts, name) && typeof (scripts as Record<string, unknown>)[name] === 'string',
  };
}

/**
 * Commands are checked against the nearest package.json at or above the
 * instruction file's scope, so packages/web/AGENTS.md uses packages/web/package.json.
 */
export function checkDeadScripts(files: ContextFile[], root: string, config: Config = defaults()): LintIssue[] {
  const commands = files.flatMap(file =>
    inlineSpans(file.content).flatMap(span => {
      const match = SCRIPT.exec(span.value);
      return match && !match[1].startsWith('-') ? [{ file, span, match }] : [];
    }),
  );
  if (!commands.length) return [];
  // Every package.json from the file's scope up to the root, nearest first.
  const cache = new Map<string, Scripts[]>();
  const chain = (scope: string): Scripts[] => {
    if (cache.has(scope)) return cache.get(scope)!;
    const own = loadScripts(root, scope ? `${scope}/package.json` : 'package.json');
    const above = scope ? chain(scope.split('/').slice(0, -1).join('/')) : [];
    const result = own ? [own, ...above] : above;
    cache.set(scope, result);
    return result;
  };
  return commands.flatMap(({ file, span, match }) => {
    const name = match[1];
    const packages = chain(scopeOf(file.name));
    if (!packages.length || config.ignoreScripts.includes(name)) return [];
    // A script defined in an enclosing package (e.g. the workspace root) also counts.
    const defined = (script: string) => packages.some(p => p.has(script));
    if (defined(name)) return [];
    const scripts = packages[0];
    const replacement = config.scriptReplacements[name];
    const fixable = replacement && defined(replacement);
    const start = span.start + match[0].indexOf(name, match[0].indexOf('run') + 3);
    return [
      {
        rule: 'dead-scripts',
        severity: 'error',
        file: file.name,
        line: span.line,
        message:
          `Referenced script '${name}' is not defined in ${scripts.path}${packages.length > 1 ? ' or an enclosing package.json' : ''}.` +
          (fixable ? ` Verified replacement: '${replacement}'.` : ''),
        ...(fixable ? { fix: { start, end: start + name.length, original: name, replacement } } : {}),
      },
    ] as LintIssue[];
  });
}
