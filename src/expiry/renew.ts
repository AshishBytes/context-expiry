import type { RenewalPlan } from './core';
import { replaceFile } from '../write';

/** Explicit write only: change the one validated date, atomically. */
export function applyRenewal(root: string, plan: RenewalPlan): void {
  replaceFile(root, plan.file, plan.before, plan.after);
}
