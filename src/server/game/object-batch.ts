import { objectRequest, parseObjectCompletion } from './openrouter.ts';

export type ObjectBatch = { id: string; model: string };
export class ObjectBatchRejected extends Error {}
export class ObjectBatchNotSubmitted extends Error {}
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function parseObjectBatch(value: unknown): ObjectBatch {
  if (
    !record(value) ||
    typeof value.id !== 'string' ||
    !/^[a-zA-Z0-9_-]{1,150}$/.test(value.id) ||
    typeof value.model !== 'string'
  )
    throw new Error('Invalid saved object batch.');
  return { id: value.id, model: value.model };
}

export async function startObjectBatch(
  date: string,
  apiKey: string,
  model: string,
  attempt: number,
  request: typeof fetch = fetch
): Promise<ObjectBatch> {
  const response = await request('https://openrouter.ai/api/v1/batches', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'X-Title': 'Specimen',
    },
    signal: AbortSignal.timeout(25000),
    body: JSON.stringify({
      endpoint: '/v1/chat/completions',
      model,
      completion_window: '24h',
      requests: [
        { custom_id: date, body: objectRequest(date, model, attempt) },
      ],
    }),
  }).catch((error: unknown) => {
    if (
      error instanceof Error &&
      /not allowed|not allowlisted|not authorized|not permitted|domain.*(?:blocked|denied)|http.*disabled/i.test(
        error.message
      )
    )
      throw new ObjectBatchNotSubmitted(
        'Reddit has not authorized the OpenRouter connection yet.'
      );
    throw error;
  });
  if (!response.ok) {
    const message = `OpenRouter batch submit returned ${response.status}.`;
    if (
      response.status >= 400 &&
      response.status < 500 &&
      response.status !== 408
    )
      throw new ObjectBatchNotSubmitted(message);
    // Timeouts and upstream failures can be ambiguous: keep the attempt charged.
    throw new Error(message);
  }
  const result: unknown = await response.json();
  if (!record(result)) throw new Error('OpenRouter did not return a batch.');
  return parseObjectBatch({ id: result.id, model });
}

export async function pollObjectBatch(
  date: string,
  apiKey: string,
  batch: ObjectBatch,
  request: typeof fetch = fetch
) {
  const response = await request(
    `https://openrouter.ai/api/v1/batches/${batch.id}`,
    {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(25000),
    }
  );
  if (!response.ok)
    throw new Error(`OpenRouter batch poll returned ${response.status}.`);
  const result: unknown = await response.json();
  if (!record(result)) throw new Error('Invalid batch response.');
  if (['failed', 'expired', 'cancelled'].includes(String(result.status)))
    throw new ObjectBatchRejected(`Object batch ${String(result.status)}.`);
  if (result.status !== 'completed' || result.results === null) return;
  if (!Array.isArray(result.results))
    throw new ObjectBatchRejected('Batch has no results.');
  const row: unknown = result.results.find(
    (value: unknown) => record(value) && value.custom_id === date
  );
  if (!record(row) || row.error || !record(row.response))
    throw new ObjectBatchRejected('Object batch request failed.');
  try {
    return parseObjectCompletion(row.response.body, date, batch.model);
  } catch (error) {
    throw new ObjectBatchRejected(
      error instanceof Error ? error.message : 'Invalid generated object.'
    );
  }
}
