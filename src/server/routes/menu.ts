import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context } from '@devvit/web/server';
import { ensureDailyPost } from '../core/post.ts';
import { prepareUpcomingObject } from '../object-library.ts';

export const menu = new Hono();
menu.post('/object-prepare', async (c) => {
  try {
    console.info('Preparing daily object library', {
      subreddit: context.subredditName,
    });
    const object = await prepareUpcomingObject();
    console.info('Daily object preparation result', {
      date: object?.date ?? 'pending',
    });
    return c.json<UiResponse>({
      showToast: object
        ? `Object ready for ${object.date}.`
        : 'Daily objects are ready or preparing in the background.',
    });
  } catch (error) {
    console.error('Object preparation failed', error);
    return c.json<UiResponse>(
      { showToast: 'Could not prepare the object. Check the app logs.' },
      400
    );
  }
});
menu.post('/post-create', async (c) => {
  try {
    const post = await ensureDailyPost();
    return c.json<UiResponse>({
      navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${post.id}`,
    });
  } catch (error) {
    console.error('Daily specimen post creation failed', error);
    return c.json<UiResponse>(
      {
        showToast:
          'The daily specimen could not be created. Please try again shortly.',
      },
      400
    );
  }
});
menu.post('/demo-create', async (c) => {
  const post = await ensureDailyPost(true);
  return c.json<UiResponse>({
    navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${post.id}`,
  });
});
