import type { DailyObject } from '../../shared/objects.ts';
import { parseObjectDesign } from '../../shared/objects.ts';
import {
  dailyPlan,
  objectCandidates,
  validateSolvable,
} from './daily-objects.ts';
import { validateCommonCuts } from './decoys.ts';

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const decodeJson = (value: unknown): unknown =>
  typeof value === 'string' ? JSON.parse(value) : value;

function decodeDesign(value: unknown): unknown {
  if (!record(value)) return value;
  // Some JSON-mode providers encode nested records as JSON strings. Decode data
  // once, then apply every geometry/bounds check exactly as for normal objects.
  return {
    ...value,
    ...(Array.isArray(value.choices)
      ? {
          choices: value.choices.map((entry: unknown) => {
            const choice = decodeJson(entry);
            return record(choice) && Array.isArray(choice.parts)
              ? { ...choice, parts: choice.parts.map(decodeJson) }
              : choice;
          }),
        }
      : {}),
    parts: Array.isArray(value.parts)
      ? value.parts.map(decodeJson)
      : value.parts,
    variants: Array.isArray(value.variants)
      ? value.variants.map((entry: unknown) => {
          const variant = decodeJson(entry);
          return record(variant) && Array.isArray(variant.changes)
            ? { ...variant, changes: variant.changes.map(decodeJson) }
            : variant;
        })
      : value.variants,
  };
}

export const OBJECT_MODEL = 'google/gemini-3.1-pro-preview';
const vector = (minimum: number, maximum: number) => ({
  type: 'array',
  items: { type: 'number', minimum, maximum },
  minItems: 3,
  maxItems: 3,
});
const transform = {
  position: vector(-1, 1),
  rotation: vector(-360, 360),
  scale: vector(0.008, 1.5),
};
const legacyDesignSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['name', 'parts', 'variants'],
  properties: {
    name: { type: 'string' },
    parts: {
      type: 'array',
      minItems: 8,
      maxItems: 70,
      items: {
        type: 'object',
        additionalProperties: false,
        required: [
          'shape',
          'position',
          'rotation',
          'scale',
          'color',
          'profile',
        ],
        properties: {
          shape: {
            type: 'string',
            enum: ['ellipsoid', 'box', 'cylinder', 'torus', 'lathe'],
          },
          ...transform,
          color: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' },
          profile: {
            type: 'array',
            maxItems: 32,
            items: {
              type: 'array',
              items: { type: 'number' },
              minItems: 2,
              maxItems: 2,
            },
          },
        },
      },
    },
    variants: {
      type: 'array',
      minItems: 6,
      maxItems: 6,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'changes'],
        properties: {
          name: { type: 'string' },
          changes: {
            type: 'array',
            minItems: 1,
            maxItems: 8,
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['part', 'position', 'rotation', 'scale'],
              properties: { part: { type: 'integer' }, ...transform },
            },
          },
        },
      },
    },
  },
};
export const designSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['name', 'choices'],
  properties: {
    name: { type: 'string' },
    choices: {
      type: 'array',
      minItems: 6,
      maxItems: 6,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'parts'],
        properties: {
          name: { type: 'string' },
          parts: { ...legacyDesignSchema.properties.parts, minItems: 20 },
        },
      },
    },
  },
};
export const objectPrompt = `You design detailed, charming, recognizable 3D everyday objects for a cross-section guessing game.
First reason through the object's recognizable silhouette and real anatomy. Plan the positions and dimensions of the major components before adding details. The object must be recognizable without a label. Prioritize its defining features over decorative stacks of shapes. For example a rotary telephone needs a low sloped body, a visible circular dial on the front/top with finger holes, and a horizontal handset connecting two earpieces resting behind the dial. Never substitute an abstract tower of rings.
Return a solid model assembled from 25-60 carefully placed parts, with functional structure and small details: rims, handles, screws, flanges, knobs, seams and feet. No text, pedestal, background or disconnected floating parts. Color palette: copper, cream, teal, burgundy, brass, polished wood. Use 3-5 coordinated colors consistently across all objects.
Coordinates are XYZ, Y up, front +Z. Position range -1 to 1. Scale is POSITIVE HALF EXTENT, not full dimensions. Rotation is Euler XYZ DEGREES. Aim for assembled bounds within [-1,1].
Shapes in local coordinates before scale and rotation:
ellipsoid = unit sphere radius 1.
box = rounded cube half-size 1, bevel radius .12.
cylinder = closed radius 1 cylinder along Y, from Y=-1 to +1.
torus = ring in XY plane, major radius .72, tube radius .28; hole along Z. Rotate X 90 for a horizontal rim.
lathe = CLOSED polygon profile [radius,y], revolved around Y, with radius 0..1 and y -1..1. Use 8-20 profile points for turned curved surfaces and hollow vessels. Last point connects back to first. Include the inner wall in hollow profiles, not a solid disk across the mouth. Other shapes must have profile:[].
Build SIX DIFFERENT recognizable objects with short everyday names. No variations of the same item, no color/size adjectives used to distinguish them. Someone should say "the teapot" or "the Taj Mahal". The daily subject is inspiration, not a requirement that every option be that object. Choose related silhouettes with different identities (e.g. palace, observatory, carousel, cathedral, pavilion, music box). Give each choice its own full parts array, not transform edits. Keep their overall dimensions comparable.
Design convincing decoys for common cuts: turn/angle/depth (0,0,0), (90,0,0), (0,90,0), then depths .25 and .5 in those directions. At least three objects should have similar but not identical central cross-sections in each of the first two directions. Use shared broad central masses, while placing recognizable features off the central planes. Avoid perfect clones or identical scans; small discrepancies are useful evidence. More deliberate angled/off-center cuts must distinguish every pair. Never change geometry depending on the chosen scan. Each model must remain one coherent object. Return a name for the collection and choices:[{name,parts},...].`;

export function objectRequest(date: string, model = OBJECT_MODEL, attempt = 1) {
  const plan = dailyPlan(date);
  // Google's constrained decoder expands the nested part/variant arrays beyond
  // its grammar limit. JSON mode plus the same server validator avoids that cap.
  const jsonMode = model.startsWith('google/');
  return {
    model,
    ...(model.startsWith('anthropic/') ? {} : { seed: plan.seed }),
    reasoning: { effort: 'low' },
    max_tokens: 24000,
    provider: { require_parameters: true },
    messages: [
      {
        role: 'system',
        content:
          objectPrompt +
          (jsonMode
            ? `\nReturn one JSON object matching this schema: ${JSON.stringify(designSchema)}`
            : ''),
      },
      {
        role: 'user',
        content: `UTC day ${date}, design seed ${plan.seed}, generation attempt ${attempt}. Theme: ${plan.subject}. Make six different recognizable objects with deceptive common cross-sections.${attempt > 1 ? ' A previous attempt failed validation. Check bounds and geometry. At least three choices must overlap in filled central scan area by 45% or more at both turn 0 and turn 90. Every pair must differ on deliberate cuts. Keep the choices different recognizable objects.' : ''}`,
      },
    ],
    response_format: jsonMode
      ? { type: 'json_object' }
      : {
          type: 'json_schema',
          json_schema: {
            name: 'specimen_object',
            strict: true,
            schema: designSchema,
          },
        },
  };
}

export async function generateObject(
  date: string,
  apiKey: string,
  model = OBJECT_MODEL,
  request: typeof fetch = fetch,
  attempt = 1
): Promise<DailyObject> {
  if (!apiKey) throw new Error('OpenRouter key is not configured.');
  const response = await request(
    'https://openrouter.ai/api/v1/chat/completions',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'X-Title': 'Specimen',
      },
      signal: AbortSignal.timeout(25000),
      body: JSON.stringify(objectRequest(date, model, attempt)),
    }
  );
  if (!response.ok) throw new Error(`OpenRouter returned ${response.status}.`);
  return parseObjectCompletion(await response.json(), date, model);
}

export function parseObjectCompletion(
  result: unknown,
  date: string,
  model: string
): DailyObject {
  if (
    typeof result !== 'object' ||
    !result ||
    !('choices' in result) ||
    !Array.isArray(result.choices)
  )
    throw new Error('OpenRouter response has no choices.');
  const choice: unknown = result.choices[0];
  if (
    typeof choice !== 'object' ||
    !choice ||
    !('message' in choice) ||
    typeof choice.message !== 'object' ||
    !choice.message ||
    !('content' in choice.message) ||
    typeof choice.message.content !== 'string' ||
    !('finish_reason' in choice) ||
    choice.finish_reason !== 'stop'
  )
    throw new Error('OpenRouter did not finish the object.');
  const design = parseObjectDesign(
    decodeDesign(JSON.parse(choice.message.content))
  );
  validateSolvable(design);
  if (design.choices) {
    if (design.choices.some((object) => object.parts.length < 20))
      throw new Error(
        'Generated objects need at least twenty detailed parts each.'
      );
    validateCommonCuts(objectCandidates(design));
  }
  return { version: 1, ...dailyPlan(date), model, design };
}
