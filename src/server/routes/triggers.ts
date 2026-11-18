import { Hono } from 'hono';
import type { TriggerResponse } from '@devvit/web/shared';
import { ensureDailyPost } from '../core/post.ts';

export const triggers = new Hono();
triggers.post('/on-app-install', async (c) => {
  try {
    await ensureDailyPost();
    return c.json<TriggerResponse>({ status: 'success' });
  } catch (error) {
    console.error('Install specimen creation failed', error);
    return c.json<TriggerResponse>(
      {
        status: 'error',
        message: 'Use the moderator menu to create today’s specimen.',
      },
      500
    );
  }
});
