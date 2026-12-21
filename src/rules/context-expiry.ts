import type { LintRule, LintIssue } from '../types';
import { scanExpiry } from '../expiry/core';
import { escapeControl as safe } from '../text';
function run(files: Parameters<LintRule>[0], config: Parameters<LintRule>[2], soon: boolean): LintIssue[] {
  const report = scanExpiry(files, { today: config.asOfDate, warningDays: config.expiryWarningDays });
  return report.issues
    .filter(i => (i.code === 'expiring') === soon)
    .map(i => ({
      rule: soon ? 'context-expiry-soon' : 'context-expiry',
      severity: soon ? 'warning' : 'error',
      file: i.file,
      line: i.line,
      message: safe(
        i.message +
          (i.owner ? ` Owner: ${i.owner}.` : '') +
          (i.reason ? ` Reason: ${i.reason}.` : '') +
          (i.id ? ` ID: ${i.id}.` : ''),
      ),
      expiry: {
        code: i.code,
        expiresOn: i.expiresOn,
        id: i.id,
        owner: i.owner,
        reason: i.reason,
        instructionLine: i.instructionLine,
      },
      // An expiry finding is never fixable by the general --fix command.
    }));
}
export const checkExpired: LintRule = (files, _root, config) => run(files, config, false);
export const checkExpiring: LintRule = (files, _root, config) => run(files, config, true);
