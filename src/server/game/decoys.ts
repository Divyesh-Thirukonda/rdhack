import type { Blueprint, ScanInput } from '../../shared/api.ts';
import { scan } from './engine.ts';

// Deliberately model likely player inputs. These are design checks, never hints.
export const COMMON_CUTS: ScanInput[] = [0, 0.25, 0.5].flatMap((offset) =>
  [
    [0, 0],
    [90, 0],
    [0, 90],
  ].map(([yaw = 0, pitch = 0]) => ({ tool: 'scan', yaw, pitch, offset }))
);
export function scanSimilarity(a: number[], b: number[]) {
  let intersection = 0,
    union = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] === 1 || b[i] === 1) union++;
    if (a[i] === 1 && b[i] === 1) intersection++;
  }
  // Empty space isn't evidence that two objects resemble each other.
  return union < 8 ? 0 : intersection / union;
}
// At each obvious central cut, at least half the board must share a plausible
// silhouette. A 45% filled-area overlap still leaves discrepancies to notice.
export function validateCommonCuts(candidates: Blueprint[]) {
  for (const cut of COMMON_CUTS.slice(0, 2)) {
    const prints = candidates.map((object) => scan(object, cut, 48).pixels);
    let plausible = false;
    for (let a = 0; a < prints.length; a++)
      for (let b = a + 1; b < prints.length; b++)
        for (let c = b + 1; c < prints.length; c++) {
          const first = prints[a] ?? [],
            second = prints[b] ?? [],
            third = prints[c] ?? [];
          if (
            Math.min(
              scanSimilarity(first, second),
              scanSimilarity(first, third),
              scanSimilarity(second, third)
            ) >= 0.45
          )
            plausible = true;
        }
    if (!plausible)
      throw new Error('Common cuts need at least three plausible objects.');
  }
}
export function chooseDecoys(pool: Blueprint[], anchor: number) {
  if (pool.length < 6) throw new Error('Need at least six different objects.');
  if (!Number.isInteger(anchor) || anchor < 0 || anchor >= pool.length)
    throw new Error('Invalid anchor object.');
  const prints = pool.map((object) =>
    COMMON_CUTS.map((cut) => scan(object, cut, 48).pixels)
  );
  const similarities = prints.map((a) =>
    prints.map((b) => a.map((cut, i) => scanSimilarity(cut, b[i] ?? [])))
  );
  let best: number[] = [],
    bestScore = -Infinity;
  function visit(group: number[], next: number) {
    if (group.length === 6) {
      if (!group.includes(anchor)) return;
      let score = 0;
      for (const member of group) {
        for (let cut = 0; cut < COMMON_CUTS.length; cut++) {
          const rivals = group
            .filter((i) => i !== member)
            .map((i) => similarities[member]?.[i]?.[cut] ?? 0)
            .sort((a, b) => b - a);
          // Reward TWO plausible alternatives, not just one near duplicate.
          score +=
            ((rivals[0] ?? 0) + 2 * (rivals[1] ?? 0)) * (cut < 2 ? 3 : 1);
        }
      }
      if (score > bestScore) {
        bestScore = score;
        best = [...group];
      }
      return;
    }
    for (let i = next; i < pool.length; i++) visit([...group, i], i + 1);
  }
  visit([], 0);
  return best;
}
