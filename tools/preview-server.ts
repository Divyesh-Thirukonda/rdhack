import { readFile } from 'node:fs/promises';
import {
  createObjectPuzzle,
  dailyPlan,
  parseDailyObject,
} from '../src/server/game/daily-objects.ts';
import { objectFixture } from '../src/server/game/object-fixture.ts';
import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { GameService } from '../src/server/game-service.ts';
import { createGameApi } from '../src/server/http-api.ts';
import { MemoryStore } from '../src/server/storage.ts';

const store = new MemoryStore();
const app = new Hono();
app.route(
  '/api',
  createGameApi(
    new GameService(
      store,
      process.env.SPECIMEN_PREVIEW_DATE
        ? () => process.env.SPECIMEN_PREVIEW_DATE ?? ''
        : undefined,
      async (date, practice) => {
        let daily;
        try {
          daily = parseDailyObject(
            JSON.parse(await readFile(`assets/generated/${date}.json`, 'utf8')),
            date
          );
        } catch (error) {
          if (!(
            error instanceof Error &&
            'code' in error &&
            error.code === 'ENOENT'
          ))
            throw error;
          daily = {
            version: 1,
            ...dailyPlan(date),
            model: 'local-fixture',
            design: objectFixture(),
          } satisfies import('../src/shared/objects.ts').DailyObject;
        }
        return createObjectPuzzle(
          daily,
          `local-preview-only-secret-never-ranked:${practice ?? 'daily'}`
        );
      },
      'objects-local-v2'
    ),
    () => ({
      id: 'local-preview',
      username: 'Local researcher',
      authenticated: false,
      environment: 'local',
    })
  )
);
app.get('/health', (c) => c.json({ ok: true, environment: 'local' }));
serve({ fetch: app.fetch, port: 3001, hostname: '127.0.0.1' }, () =>
  console.log(
    'Specimen local API: http://127.0.0.1:3001 (in-memory preview; unranked)'
  )
);
