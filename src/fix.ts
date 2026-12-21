import { ContextFile, LintIssue, TextEdit } from './types';
import { entry, readRepoFile } from './repository';
import { estimateTokens } from './rules/token-bloat';
import { replaceFile } from './write';

export interface FixPlan {
  file: string;
  edits: TextEdit[];
  before: string;
  after: string;
}
export function planFixes(files: ContextFile[], issues: LintIssue[]): FixPlan[] {
  return files.flatMap(file => {
    const edits = issues
      .filter(i => i.file === file.name && i.fix)
      .map(i => i.fix!)
      .sort((a, b) => a.start - b.start);
    let cursor = 0;
    let after = '';
    for (const edit of edits) {
      if (
        !Number.isInteger(edit.start) ||
        !Number.isInteger(edit.end) ||
        edit.start < cursor ||
        edit.end <= edit.start ||
        edit.end > file.content.length ||
        file.content.slice(edit.start, edit.end) !== edit.original
      ) {
        throw new Error(`Unsafe or overlapping fix in ${file.name}`);
      }
      after += file.content.slice(cursor, edit.start) + edit.replacement;
      cursor = edit.end;
    }
    after += file.content.slice(cursor);
    return edits.length && after !== file.content ? [{ file: file.name, edits, before: file.content, after }] : [];
  });
}
export function describeFixes(plans: FixPlan[]) {
  return plans.map(plan => ({
    file: plan.file,
    replacements: plan.edits.map(edit => ({
      line: plan.before.slice(0, edit.start).split('\n').length,
      from: edit.original,
      to: edit.replacement,
    })),
    estimatedTokenDelta: estimateTokens(plan.after) - estimateTokens(plan.before),
  }));
}
/** Atomic per-file replacement, preserving mode; no deletion of instructions. */
export function applyFixes(root: string, plans: FixPlan[]): void {
  // Validate all inputs before the first write. This is not a multi-file transaction.
  for (const plan of plans) {
    if (entry(root, plan.file) !== 'file' || readRepoFile(root, plan.file) !== plan.before) {
      throw new Error(`Refusing to fix changed or non-regular file: ${plan.file}`);
    }
  }
  for (const plan of plans) replaceFile(root, plan.file, plan.before, plan.after);
}
