import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { generateObject } from '../src/server/game/openrouter.ts';
import { parseDailyObject } from '../src/server/game/daily-objects.ts';

try {
  process.loadEnvFile();
} catch {
  /* Env may be supplied by the runner. */
}
const date =
  process.argv[2] ?? new Date(Date.now() + 86400000).toISOString().slice(0, 10);
const folder = resolve('assets/generated');
const file = resolve(folder, `${date}.json`);
let existing: string | undefined;
try {
  existing = await readFile(file, 'utf8');
} catch (error) {
  if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT'))
    throw error;
}
if (existing) {
  parseDailyObject(JSON.parse(existing), date);
  console.log(`Using saved object for ${date}. No AI request sent.`);
} else {
  const object = await generateObject(
    date,
    process.env.OPENROUTER_API_KEY ?? '',
    process.env.SPECIMEN_OBJECT_MODEL,
    // Local builds can wait longer than Reddit's 30-second HTTP limit.
    (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(180000) }),
    Number(process.argv[3] ?? 1)
  );
  await mkdir(folder, { recursive: true });
  await writeFile(file, JSON.stringify(object, null, 2) + '\n', { flag: 'wx' });
  console.log(
    `Saved ${object.design.name}: ${object.design.choices?.length ?? object.design.variants.length} choices, ${date}.`
  );
}
