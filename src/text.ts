/**
 * Make untrusted text safe for terminal and report output by replacing C0/C1
 * control characters (escape sequences, carriage returns, bells) with visible
 * \uXXXX escapes. Instruction files are repository content and may be hostile.
 */
export function escapeControl(text: string): string {
  return text.replace(/[\x00-\x1f\x7f-\x9f]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
}
