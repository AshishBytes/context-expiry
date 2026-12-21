import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { entry, readRepoFile } from './repository';

/**
 * Replace one repository file atomically, and only if it still holds `before`.
 *
 * The new content is written to an exclusive temporary file in the same
 * directory (same filesystem), given the original permission bits, re-checked
 * against `before` immediately before the rename, then renamed over the target.
 * The temporary file is always removed. Symlinks and non-regular files are refused.
 */
export function replaceFile(root: string, name: string, before: string, after: string): void {
  if (entry(root, name) !== 'file' || readRepoFile(root, name) !== before) {
    throw new Error(`Refusing to write ${name}: it changed or is not a regular repository file.`);
  }
  const target = path.join(root, name);
  const mode = fs.lstatSync(target).mode & 0o777;
  const temporary = path.join(path.dirname(target), `.context-expiry-${randomUUID()}.tmp`);
  try {
    fs.writeFileSync(temporary, after, { encoding: 'utf8', flag: 'wx', mode });
    fs.chmodSync(temporary, mode);
    if (readRepoFile(root, name) !== before)
      throw new Error(`Refusing to write ${name}: it changed during the update.`);
    fs.renameSync(temporary, target);
  } finally {
    if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
  }
}
