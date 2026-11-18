import { readFile, writeFile, mkdir } from 'node:fs/promises';
import {
  parseDailyObject,
  objectCandidates,
  validateSolvable,
} from '../src/server/game/daily-objects.ts';
import { objectVariant } from '../src/shared/objects.ts';
import { chooseDecoys } from '../src/server/game/decoys.ts';
const raw = JSON.parse(
  await readFile('src/server/game/generated-days.json', 'utf8')
);
const days = raw.map((day: { date: string }) =>
  parseDailyObject(day, day.date)
);
if (
  days.some(
    (day: import('../src/shared/objects.ts').DailyObject) => day.design.choices
  )
)
  throw new Error(
    'Already migrated. Read original models from the previous-edition backup instead.'
  );
const names = [
  'Telephone',
  'Typewriter',
  'Key',
  'Camera',
  'Carousel',
  'Music box',
  'Hole punch',
  'Spinning top',
  'Teapot',
];
const choices = days.map(
  (day: import('../src/shared/objects.ts').DailyObject, i: number) => ({
    name: names[i] ?? day.design.name,
    parts: objectVariant(day.design, 0).parts,
  })
);
const pool = objectCandidates({
  name: 'Objects',
  parts: [],
  variants: [],
  choices,
});
await mkdir('assets/generation-drafts/previous-edition', { recursive: true });
for (let i = 0; i < days.length; i++) {
  const day = days[i];
  const indices = chooseDecoys(pool, i);
  const design = {
    name: 'Objects',
    parts: [],
    variants: [],
    choices: indices
      .map((index) => choices[index])
      .filter((value: unknown) => value !== undefined),
  };
  validateSolvable(design);
  await writeFile(
    `assets/generation-drafts/previous-edition/${day.date}.json`,
    JSON.stringify(day, null, 2)
  );
  await writeFile(
    `assets/generated/${day.date}.json`,
    JSON.stringify({ ...day, design }, null, 2) + '\n'
  );
  console.log(
    day.date,
    design.choices.map((choice: { name: string }) => choice.name).join(', ')
  );
}
