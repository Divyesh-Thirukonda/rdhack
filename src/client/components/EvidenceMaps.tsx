import type { Evidence, Observation } from '../../shared/api';
import { EvidenceDisplay } from './EvidenceDisplay';
import { SpecimenModel } from './SpecimenModel';

const names = { scan: 'Scan', tilt: 'Tilt', magnet: 'Magnet' };

export const EvidenceMaps = ({
  opening,
  evidence,
  index,
  onSelect,
}: {
  opening: Observation;
  evidence: Evidence[];
  index: number;
  onSelect: (index: number) => void;
}) => {
  const objectOpening = opening.tool === 'scan' && opening.subject === 'object';
  const observation =
    evidence[index - 1]?.observation ??
    (objectOpening ? evidence[0]?.observation : opening);
  if (!observation) return null;
  return (
    <div className="saved-maps">
      <div className="evidence-log" aria-label="Saved maps">
        {!objectOpening && (
          <button
            className={index === 0 ? 'active' : ''}
            aria-pressed={index === 0}
            onClick={() => onSelect(0)}
          >
            First look
          </button>
        )}
        {evidence.map((entry, i) => (
          <button
            key={entry.id}
            className={index === i + 1 ? 'active' : ''}
            aria-pressed={index === i + 1}
            onClick={() => onSelect(i + 1)}
          >
            {names[entry.observation.tool]} {i + 1}
          </button>
        ))}
      </div>
      <div className="print-pair" key={index}>
        <SpecimenModel
          variant="print"
          input={observation.input}
          label={
            observation.tool === 'scan'
              ? 'Saved scan plane in a 3D cube. The pink corner matches the map’s top left'
              : `Saved ${names[observation.tool].toLowerCase()} setup in a 3D cube`
          }
        />
        <span className="print-arrow" aria-hidden="true">
          →
        </span>
        <div
          className={`printed-map ${observation.tool === 'scan' ? 'has-corner' : ''}`}
        >
          <EvidenceDisplay observation={observation} />
        </div>
      </div>
    </div>
  );
};
