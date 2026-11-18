import { randomInt } from 'node:crypto';
import { getPuzzle } from './game/content.ts';
import { scan } from './game/engine.ts';
import type { Puzzle } from './storage.ts';

// Select only when Redis creates the daily puzzle, so a public date or published
// content generator never identifies the answer. All players read the stored target.
export function createPuzzle(date: string, practiceIndex?: number): Puzzle {
  const puzzle = getPuzzle(date, practiceIndex);
  if (practiceIndex !== undefined) return puzzle;
  const target =
    puzzle.public.candidates[randomInt(puzzle.public.candidates.length)];
  if (!target) throw new Error('No specimen candidates are available.');
  return {
    public: {
      ...puzzle.public,
      opening: scan(target, puzzle.public.opening.input),
    },
    target,
  };
}
