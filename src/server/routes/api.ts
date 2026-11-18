import { randomUUID } from 'node:crypto';
import { context, reddit, redis } from '@devvit/web/server';
import { createGameApi } from '../http-api.ts';
import { activeGameService } from '../object-library.ts';

export const api = createGameApi(
  activeGameService,
  async (c) => {
    const userId = context.userId;
    const guest = c.req.header('x-specimen-guest');
    const guestId =
      guest && /^[a-zA-Z0-9-]{16,80}$/.test(guest) ? guest : randomUUID();
    return {
      id: userId ?? `guest-${guestId}`,
      username: userId
        ? ((await reddit.getCurrentUsername()) ?? 'Researcher')
        : 'Guest researcher',
      authenticated: Boolean(userId),
      environment: 'reddit',
    };
  },
  async () =>
    context.postId
      ? ((await redis.get(`specimen:post-date:${context.postId}`)) ?? undefined)
      : undefined
);
