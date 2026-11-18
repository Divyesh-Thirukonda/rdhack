import { Hono } from 'hono';
import { GameError, GameService } from './game-service.ts';
import type { Actor } from './storage.ts';
import type { ApiError } from '../shared/api.ts';
import type { Context } from 'hono';

export function createGameApi(
  service: GameService | (() => Promise<GameService>),
  actorFor: (c: Context) => Actor | Promise<Actor>,
  pinnedDate: () => Promise<string | undefined> = async () => undefined
) {
  const getService = () =>
    typeof service === 'function' ? service() : Promise.resolve(service);
  const app = new Hono();
  app.use('*', async (c, next) => {
    c.header('Cache-Control', 'no-store');
    if (Number(c.req.header('content-length') ?? '0') > 8192)
      return c.json({ error: 'Request too large.' }, 413);
    await next();
  });
  app.get('/init', async (c) => {
    const mode = c.req.query('mode') ?? 'daily';
    if (mode !== 'daily' && mode !== 'practice')
      throw new GameError('Unknown game mode.');
    const practice = Number(c.req.query('practice') ?? 0);
    return c.json(
      await (
        await getService()
      ).init(await actorFor(c), mode, practice, await pinnedDate())
    );
  });
  for (const kind of [
    'action',
    'guess',
    'reveal',
    'reset',
    'commit',
  ] satisfies ('action' | 'guess' | 'reveal' | 'reset' | 'commit')[]) {
    app.post(`/${kind}`, async (c) => {
      let body: unknown;
      try {
        body = await c.req.json();
      } catch {
        throw new GameError('Invalid request body.');
      }
      return c.json(
        await (await getService()).mutate(await actorFor(c), kind, body)
      );
    });
  }
  app.onError((error, c) => {
    if (error instanceof GameError) {
      const body: ApiError = error.state
        ? { error: error.message, state: error.state }
        : { error: error.message };
      return c.json(body, error.status);
    }
    console.error('Specimen API failed', error);
    return c.json(
      { error: 'The lab could not save that action. Please try again.' },
      500
    );
  });
  return app;
}
