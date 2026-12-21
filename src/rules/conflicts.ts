import { ContextFile, LintIssue } from '../types';
import { visibleLines } from '../markdown';
import { scopeOf } from '../repository';
const MANAGER = '(npm|pnpm|yarn|bun)';
// Only affirmative, explicit directives. Skip alternatives, conditional guidance,
// negatives and comparisons rather than treating any mention as a command.
const DIRECTIVE = new RegExp('^(?:(?:always|only|must)\\s+)?(?:use|run)\\s+' + MANAGER + '(?:\\b|$)', 'i');
const PACKAGE_MANAGER = new RegExp('^package manager\\s*:\\s*' + MANAGER + '\\s*[.!]?$', 'i');
/**
 * Files are compared only within the same scope: root files (plus root
 * .github/copilot-instructions.md and .cursor/rules) form one group, and each
 * nested folder with its own instruction files forms another. Different packages
 * in a monorepo may legitimately use different package managers.
 */
export function checkConflicts(files: ContextFile[]): LintIssue[] {
  const scopes = new Map<string, ContextFile[]>();
  for (const file of files) {
    const scope = scopeOf(file.name);
    scopes.set(scope, [...(scopes.get(scope) ?? []), file]);
  }
  const issues: LintIssue[] = [];
  for (const group of scopes.values()) {
    const choices = new Map<string, { file: string; line: number }>();
    for (const file of group) {
      for (const line of visibleLines(file.content)) {
        const text = line.text
          .trim()
          .replace(/^[-*+]\s+|^\d+\.\s+/, '')
          .replace(/[`*]/g, '');
        if (
          /\b(?:if|unless|when|or|either|not|never|instead|versus|vs|except|previously|formerly|without|for|on|in|e\.g\.)\b/i.test(
            text,
          )
        )
          continue;
        // Do not interpret a line containing multiple manager names.
        const managers = new Set(text.match(/\b(?:npm|pnpm|yarn|bun)\b/gi)?.map(s => s.toLowerCase()));
        if (managers.size !== 1) continue;
        const match = DIRECTIVE.exec(text) ?? PACKAGE_MANAGER.exec(text);
        if (!match) continue;
        const manager = match[1].toLowerCase();
        if (!choices.has(manager)) choices.set(manager, { file: file.name, line: line.line });
      }
    }
    if (choices.size < 2) continue;
    const first = [...choices.values()][0];
    const detail = Array.from(choices.entries(), ([manager, loc]) => `${manager} (${loc.file}:${loc.line})`).join(
      ' vs ',
    );
    issues.push({
      rule: 'conflicting-tools',
      severity: 'error',
      ...first,
      message: `Conflicting package manager directives: ${detail}.`,
    });
  }
  return issues;
}
