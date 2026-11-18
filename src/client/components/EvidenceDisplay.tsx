import { useEffect, useRef } from 'react';
import type { Observation, ScanEvidence } from '../../shared/api';

const ScanImage = ({ observation }: { observation: ScanEvidence }) => {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    const palette = ['#bec8ad', '#408d83', '#e48e4a', '#e9efdd'];
    for (let y = 0; y < observation.size; y++)
      for (let x = 0; x < observation.size; x++) {
        ctx.fillStyle =
          palette[observation.pixels[y * observation.size + x] ?? 0] ??
          '#bec8ad';
        ctx.fillRect(x, y, 1, 1);
      }
  }, [observation]);
  return (
    <div className="scan-display">
      <span className="crosshair tl" />
      <span className="crosshair br" />
      <canvas
        ref={canvas}
        width={observation.size}
        height={observation.size}
        role="img"
        aria-label={
          observation.subject === 'object'
            ? 'Object cross-section. Green is the object; sage is empty space.'
            : 'Cross-section measurement. Green pixels are channels; orange pixels are the bead; sage is solid.'
        }
      />
      <span className="scan-ruler x" />
      <span className="scan-ruler y" />
    </div>
  );
};

export const EvidenceDisplay = ({
  observation,
  small = false,
}: {
  observation: Observation;
  small?: boolean;
}) => {
  if (observation.tool === 'scan')
    return (
      <div className={`observation scan-observation ${small ? 'small' : ''}`}>
        <ScanImage observation={observation} />
        <div className="evidence-key">
          <span>
            <i className="key-channel" />
            {observation.subject === 'object' ? 'object' : 'channel'}
          </span>
          {observation.subject !== 'object' && (
            <span>
              <i className="key-bead" />
              bead
            </span>
          )}
          <span>
            <i className="key-solid" />
            {observation.subject === 'object' ? 'empty' : 'solid'}
          </span>
        </div>
      </div>
    );
  const impacts = observation.impacts;
  const maxTime = Math.max(1, ...impacts.map((i) => i.time));
  const points = observation.tool === 'magnet' ? observation.pull : [];
  const maxPull = Math.max(0.001, ...points);
  return (
    <div className={`observation waveform-observation ${small ? 'small' : ''}`}>
      <div className="signal-label">
        {observation.tool === 'tilt' ? 'Hits over time' : 'Magnet pull'}
      </div>
      <svg
        viewBox="0 0 240 118"
        className="waveform"
        role="img"
        aria-label={
          observation.tool === 'tilt'
            ? `${impacts.length} recorded impacts. ${observation.settled ? 'Bead settled.' : 'Bead still moving.'}`
            : `Magnetic pull trace and ${impacts.length} impacts.`
        }
      >
        {[20, 40, 60, 80, 100].map((y) => (
          <line
            key={y}
            x1="0"
            y1={y}
            x2="240"
            y2={y}
            stroke="#d5dfc7"
            strokeWidth="1"
          />
        ))}
        {[20, 60, 100, 140, 180, 220].map((x) => (
          <line
            key={x}
            x1={x}
            y1="0"
            x2={x}
            y2="118"
            stroke="#d5dfc7"
            strokeWidth="1"
          />
        ))}
        <line x1="0" y1="89" x2="240" y2="89" stroke="#98ae91" />
        {observation.tool === 'magnet' && (
          <polyline
            fill="none"
            stroke="#9d75b6"
            strokeWidth="2"
            points={points
              .map(
                (p, i) =>
                  `${8 + (i / Math.max(1, points.length - 1)) * 224},${89 - (p / maxPull) * 65}`
              )
              .join(' ')}
          />
        )}
        {impacts.map((impact, i) => {
          const x = 12 + (impact.time / maxTime) * 214,
            height = Math.max(10, Math.min(65, impact.intensity * 42));
          return (
            <path
              key={i}
              d={`M${x - 4},89 L${x - 1},${89 - height} L${x + 2},${89 + height * 0.28} L${x + 5},89`}
              fill="none"
              stroke="#d88c42"
              strokeWidth="2"
            />
          );
        })}
      </svg>
      <div className="signal-summary">
        <strong>
          {impacts.length} {impacts.length === 1 ? 'hit' : 'hits'}
        </strong>
        <span>
          {observation.tool === 'tilt'
            ? observation.settled
              ? 'settled'
              : 'moving'
            : ''}
        </span>
      </div>
      {observation.tool === 'tilt' && impacts.length === 0 && (
        <p className="quiet-hint">
          No collision in this direction. That is useful evidence.
        </p>
      )}
    </div>
  );
};
