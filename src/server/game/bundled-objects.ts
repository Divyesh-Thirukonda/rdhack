import days from './generated-days.json' with { type: 'json' };
import batches from './generated-batches.json' with { type: 'json' };
import { parseDailyObject } from './daily-objects.ts';
import type { ObjectBatch } from './object-batch.ts';

const pendingBatches: (ObjectBatch & { date: string })[] = batches;

// These are frozen OpenRouter outputs, included while Reddit reviews HTTP access.
// Only exact dates match. Never reuse yesterday's object as a fallback.
export function bundledObject(date: string) {
  const day = days.find((value) => value.date === date);
  return day ? parseDailyObject(day, date) : undefined;
}

// Resume the same paid job after deployment instead of submitting it twice.
export function bundledObjectBatch(date: string) {
  return pendingBatches.find((batch) => batch.date === date);
}
