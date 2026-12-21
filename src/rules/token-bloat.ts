import { ContextFile, LintIssue, Config } from '../types';
import { defaults } from '../config';
export const estimateTokens = (text: string): number => Math.ceil(text.length / 4);
export function checkTokenBloat(files: ContextFile[], _root = '', config: Config = defaults()): LintIssue[] {
  return files.flatMap(file => {
    const estimated = estimateTokens(file.content);
    return estimated > config.maxTokens
      ? [
          {
            rule: 'token-bloat',
            severity: 'warning',
            file: file.name,
            message: `Estimated ${estimated} tokens exceeds the configured budget of ${config.maxTokens} (approx. 4 characters/token).`,
          },
        ]
      : [];
  });
}
