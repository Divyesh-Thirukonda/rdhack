import { readdir, readFile, writeFile } from 'node:fs/promises';
import {
  parseDailyObject,
  validateSolvable,
  objectCandidates,
} from '../src/server/game/daily-objects.ts';
import { validateCommonCuts } from '../src/server/game/decoys.ts';
import { parseObjectBatch } from '../src/server/game/object-batch.ts';

const files = (await readdir('assets/generated'))
  .filter((file) => /^\d{4}-\d{2}-\d{2}\.json$/.test(file))
  .sort();
const days = await Promise.all(
  files.map(async (file) => {
    const day = parseDailyObject(
      JSON.parse(await readFile(`assets/generated/${file}`, 'utf8')),
      file.slice(0, 10)
    );
    validateSolvable(day.design);
    if (day.design.choices) validateCommonCuts(objectCandidates(day.design));
    return day;
  })
);
await writeFile(
  'src/server/game/generated-days.json',
  JSON.stringify(days) + '\n'
);
const batches = await Promise.all(
  (await readdir('assets/generated'))
    .filter((file) => /^batch-\d{4}-\d{2}-\d{2}\.json$/.test(file))
    .map(async (file) => ({
      date: file.slice(6, 16),
      ...parseObjectBatch(
        JSON.parse(await readFile(`assets/generated/${file}`, 'utf8'))
      ),
    }))
);
await writeFile(
  'src/server/game/generated-batches.json',
  JSON.stringify(
    batches.filter((batch) => !days.some((day) => day.date === batch.date))
  ) + '\n'
);
console.log(
  `Bundled ${days.length} frozen AI objects: ${days.map((day) => day.date).join(', ')}.`
);
