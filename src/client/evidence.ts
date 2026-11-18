import type { Observation } from '../shared/api';

export const evidenceDescription = (observation: Observation) => {
  const input = observation.input;
  if (input.tool === 'scan') return `${input.yaw}° / ${input.pitch}° · depth ${input.offset.toFixed(2)}`;
  if (input.tool === 'tilt') return `${input.yaw}° / ${input.pitch}°`;
  return `Face ${input.face.toUpperCase()} · ${input.u.toFixed(2)}, ${input.v.toFixed(2)}`;
};
