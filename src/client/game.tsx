import './index.css';
import {
  StrictMode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createRoot } from 'react-dom/client';
import type {
  ApiError,
  ExperimentInput,
  GameMode,
  GameState,
  MagnetInput,
  Observation,
  Tool,
} from '../shared/api';
import { MAX_GUESSES, TOOL_COST, WRONG_GUESS_PENALTY } from '../shared/api';
import { SpecimenModel } from './components/SpecimenModel';
import { EvidenceMaps } from './components/EvidenceMaps';

type RequestBody = Record<string, unknown>;
const toolNames: Record<Tool, string> = {
  scan: 'Scan',
  tilt: 'Tilt',
  magnet: 'Magnet',
};
const faces: MagnetInput['face'][] = ['x+', 'x-', 'y+', 'y-', 'z+', 'z-'];
const letter = (index: number) => String.fromCharCode(65 + index);

function sameExperiment(a: ExperimentInput, b: ExperimentInput) {
  if (a.tool === 'scan' && b.tool === 'scan')
    return a.yaw === b.yaw && a.pitch === b.pitch && a.offset === b.offset;
  if (a.tool === 'tilt' && b.tool === 'tilt')
    return a.yaw === b.yaw && a.pitch === b.pitch;
  if (a.tool === 'magnet' && b.tool === 'magnet')
    return a.face === b.face && a.u === b.u && a.v === b.v;
  return false;
}
function getGuestId() {
  try {
    const id = localStorage.getItem('specimen-guest') ?? crypto.randomUUID();
    localStorage.setItem('specimen-guest', id);
    return id;
  } catch {
    return crypto.randomUUID();
  }
}
const guestId = getGuestId();

const ToolIcon = ({ tool }: { tool: Tool }) => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 20 20"
    fill="none"
    aria-hidden="true"
  >
    {tool === 'scan' ? (
      <>
        <path
          d="M3 6V3h3M14 3h3v3M17 14v3h-3M6 17H3v-3M1 10h18"
          stroke="currentColor"
          strokeWidth="2"
        />
        <path d="M6 6h8v8H6z" fill="currentColor" opacity=".2" />
      </>
    ) : tool === 'tilt' ? (
      <>
        <path
          d="m3 11 13-5 2 4-13 5zM4 18h12M10 14v4"
          stroke="currentColor"
          strokeWidth="2"
        />
        <path d="M5 4h3v3H5z" fill="currentColor" />
      </>
    ) : (
      <path
        d="M4 3h4v8a2 2 0 0 0 4 0V3h4v8a6 6 0 0 1-12 0V3ZM4 7h4M12 7h4"
        stroke="currentColor"
        strokeWidth="2"
      />
    )}
  </svg>
);
const Brand = () => (
  <div className="brand">
    <svg width="29" height="32" viewBox="0 0 33 36" aria-hidden="true">
      <path
        d="m16 2 14 7v17l-14 8L2 26V9z"
        fill="#f6cd7d"
        stroke="#554771"
        strokeWidth="2"
      />
      <path
        d="m2 9 14 8 14-8M16 17v17"
        fill="none"
        stroke="#554771"
        strokeWidth="2"
      />
      <path
        d="m9 6 14 8M9 13v9l7 4"
        fill="none"
        stroke="#d27770"
        strokeWidth="2"
      />
    </svg>
    <span>whats-in-da-box?</span>
  </div>
);
const Slider = ({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  suffix = '°',
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
}) => (
  <label className="slider-control">
    <span>
      {label}
      <b>
        {step < 1 ? value.toFixed(2) : value}
        {suffix}
      </b>
    </span>
    <input
      aria-label={label}
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(event) => onChange(Number(event.target.value))}
    />
  </label>
);

export const App = () => {
  const [state, setState] = useState<GameState>();
  const [mode, setMode] = useState<GameMode>('daily');
  const [practice, setPractice] = useState(0);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [retry, setRetry] = useState<{ path: string; body: RequestBody }>();
  const [tool, setTool] = useState<Tool>('scan');
  const [yaw, setYaw] = useState(0);
  const [pitch, setPitch] = useState(0);
  const [offset, setOffset] = useState(0);
  const [face, setFace] = useState<MagnetInput['face']>('z+');
  const [u, setU] = useState(0);
  const [v, setV] = useState(0);
  const [evidenceIndex, setEvidenceIndex] = useState(0);
  const [selected, setSelected] = useState('');
  const [help, setHelp] = useState(false);
  const [leaderboard, setLeaderboard] = useState(false);
  const [mapsOpen, setMapsOpen] = useState(false);
  const [confirmGuess, setConfirmGuess] = useState(false);
  const [confirmReveal, setConfirmReveal] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [replayKey, setReplayKey] = useState(0);
  const [reload, setReload] = useState(0);
  const requestSequence = useRef(0);
  const noticeTimeout = useRef<ReturnType<typeof setTimeout>>(undefined);
  const mapsAnchor = useRef<HTMLElement>(null);
  const lastControl = useRef<HTMLElement | null>(null);
  const modalOpen =
    help ||
    leaderboard ||
    mapsOpen ||
    confirmGuess ||
    confirmReveal ||
    confirmReset;

  const flash = useCallback((message: string) => {
    setNotice(message);
    clearTimeout(noticeTimeout.current);
    noticeTimeout.current = setTimeout(() => setNotice(''), 4500);
  }, []);
  const showPrintedMap = () => {
    if (window.matchMedia('(max-width: 650px)').matches)
      requestAnimationFrame(() =>
        mapsAnchor.current?.scrollIntoView({
          block: 'nearest',
          behavior: 'smooth',
        })
      );
  };
  useEffect(() => {
    const controller = new AbortController();
    const sequence = ++requestSequence.current;
    const load = async () => {
      setLoading(true);
      setState(undefined);
      setError('');
      setRetry(undefined);
      try {
        const response = await fetch(
          `/api/init?mode=${mode}&practice=${practice}`,
          {
            headers: { 'x-specimen-guest': guestId },
            signal: controller.signal,
          }
        );
        if (!response.ok) throw new Error('Could not connect. Try again.');
        const data: GameState = await response.json();
        if (sequence !== requestSequence.current) return;
        setState(data);
        setEvidenceIndex(data.run.evidence.length);
        setSelected('');
        setMapsOpen(false);
        setConfirmGuess(false);
        setTool('scan');
        setYaw(0);
        setPitch(0);
        setOffset(0);
        try {
          if (!localStorage.getItem('specimen-intro-v2')) setHelp(true);
        } catch {
          /* Help is always available. */
        }
      } catch (cause) {
        if (!controller.signal.aborted)
          setError(
            cause instanceof Error ? cause.message : 'Could not connect.'
          );
      } finally {
        if (!controller.signal.aborted && sequence === requestSequence.current)
          setLoading(false);
      }
    };
    void load();
    return () => controller.abort();
  }, [mode, practice, reload]);
  useEffect(() => () => clearTimeout(noticeTimeout.current), []);

  const input = useMemo<ExperimentInput>(
    () =>
      tool === 'scan'
        ? { tool, yaw, pitch, offset }
        : tool === 'tilt'
          ? { tool, yaw, pitch }
          : { tool, face, u, v },
    [tool, yaw, pitch, offset, face, u, v]
  );
  const activeRecord =
    evidenceIndex > 0 ? state?.run.evidence[evidenceIndex - 1] : undefined;
  const observation: Observation | undefined =
    activeRecord?.observation ?? state?.puzzle.opening;
  const answerIndex =
    state?.puzzle.candidates.findIndex(
      (c) => c.id === state.run.reveal?.targetId
    ) ?? -1;
  const revealedBlueprint = state?.puzzle.candidates[answerIndex];
  const ended = !!state && state.run.status !== 'playing';
  const collecting = !!state && !ended && state.run.phase === 'collecting';
  const hasScan =
    state?.run.evidence.some((e) => e.observation.tool === 'scan') ?? false;
  const reserveScan =
    !hasScan &&
    tool !== 'scan' &&
    (state?.run.credits ?? 0) - TOOL_COST[tool] < TOOL_COST.scan;
  const activeFrames = activeRecord
    ? state?.run.reveal?.replays.find((r) => r.evidenceId === activeRecord.id)
        ?.frames
    : undefined;
  const existingReading = state
    ? [
        state.puzzle.opening,
        ...state.run.evidence.map((e) => e.observation),
      ].findIndex(
        (reading, index) =>
          (index > 0 || state.puzzle.opening.subject !== 'object') &&
          sameExperiment(reading.input, input)
      )
    : -1;
  const motionReplays =
    state?.run.reveal?.replays.filter((replay) => replay.frames.length > 1) ??
    [];

  const send = async (path: string, body: RequestBody) => {
    if (pending) return;
    setPending(true);
    setError('');
    setRetry(undefined);
    try {
      const response = await fetch(path, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-specimen-guest': guestId,
        },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        const failure: ApiError = await response.json();
        if (failure.state) setState(failure.state);
        setError(failure.error || 'Could not save. Try again.');
        if (response.status >= 500) setRetry({ path, body });
        return;
      }
      const data: GameState = await response.json();
      const before = state;
      setState(data);
      if (path === '/api/action') {
        setEvidenceIndex(data.run.evidence.length);
        showPrintedMap();
      }
      if (path === '/api/guess') {
        if (data.run.wrongGuesses > (before?.run.wrongGuesses ?? 0)) {
          setSelected('');
          flash(`Not that one. −${WRONG_GUESS_PENALTY} points.`);
        }
      }
      if (path === '/api/commit') {
        setConfirmGuess(false);
        setSelected('');
        window.scrollTo({ top: 0, behavior: 'instant' });
      }
      if (path === '/api/reveal') {
        setConfirmReveal(false);
        setMapsOpen(false);
      }
      if (path === '/api/reset') {
        setConfirmReset(false);
        setSelected('');
        setEvidenceIndex(0);
        setTool('scan');
        setYaw(0);
        setPitch(0);
        setOffset(0);
        setMapsOpen(false);
        flash('Fresh start.');
      }
    } catch {
      setError('Connection lost. Retry to save.');
      setRetry({ path, body });
    } finally {
      setPending(false);
    }
  };
  const act = (path: string, extra: RequestBody = {}) => {
    if (!state || pending) return;
    void send(path, {
      runId: state.run.id,
      revision: state.run.revision,
      actionId: crypto.randomUUID(),
      ...extra,
    });
  };
  const copyResult = async () => {
    if (!state) return;
    const run = state.run;
    const symbols: Record<Tool, string> = { scan: '▦', tilt: '↘', magnet: '∩' };
    const result = `whats-in-da-box? #${state.puzzle.number}${run.mode === 'practice' ? ' · Practice' : !run.ranked ? ' · Replay' : ''}\n${run.status === 'won' ? `${run.score} points` : 'Better luck tomorrow'}\n${run.evidence.map((e) => symbols[e.observation.tool]).join(' ') || 'No tests'}\n${12 - run.credits}/12 power · ${run.guesses.length}/3 guesses`;
    try {
      await navigator.clipboard.writeText(result);
      flash('Copied!');
    } catch {
      setError('Could not copy in this browser.');
    }
  };
  const closeModals = () => {
    try {
      localStorage.setItem('specimen-intro-v2', '1');
    } catch {
      /* Optional preference. */
    }
    setHelp(false);
    setLeaderboard(false);
    setMapsOpen(false);
    setConfirmGuess(false);
    setConfirmReveal(false);
    setConfirmReset(false);
    lastControl.current?.focus();
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeModals();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <main
      className="lab-app"
      onFocusCapture={(event) => {
        if (!modalOpen && event.target instanceof HTMLElement)
          lastControl.current = event.target;
      }}
    >
      <header className="site-header">
        <Brand />
        <div className="header-actions">
          <button
            className="text-button"
            onClick={() => setMode(mode === 'daily' ? 'practice' : 'daily')}
            disabled={pending || loading}
          >
            {mode === 'daily' ? 'Practice' : 'Daily'}
          </button>
          <button
            className="icon-button"
            onClick={() => setConfirmReset(true)}
            disabled={pending || loading || !state}
            aria-label="Reset game"
            title="Reset game"
          >
            ↻
          </button>
          <button
            className="icon-button"
            onClick={() => setHelp(true)}
            aria-label="How to play"
          >
            ?
          </button>
        </div>
      </header>
      {loading ? (
        <div className="loading-lab">
          <span className="loading-cube">◇</span>
          <h1>Loading…</h1>
        </div>
      ) : !state ? (
        <div className="loading-lab">
          <h1>Could not connect</h1>
          <p>{error}</p>
          <button
            className="primary-button"
            onClick={() => setReload((r) => r + 1)}
          >
            Retry
          </button>
        </div>
      ) : (
        <>
          <section className="case-bar">
            <h1>
              {mode === 'daily' ? (
                `Daily #${String(state.puzzle.number).padStart(3, '0')}`
              ) : (
                <label className="practice-picker">
                  Practice{' '}
                  <select
                    aria-label="Practice case"
                    value={practice}
                    onChange={(event) =>
                      setPractice(Number(event.target.value))
                    }
                    disabled={pending}
                  >
                    {[0, 1, 2].map((i) => (
                      <option key={i} value={i}>
                        {i + 1}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {!state.run.ranked && (
                <small>
                  {mode === 'practice'
                    ? ''
                    : state.environment === 'local'
                      ? 'Preview'
                      : 'Unranked'}
                </small>
              )}
            </h1>
            <div className="case-metrics">
              {collecting && (
                <div
                  className="power-stat"
                  title="Power is only spent on experiments"
                >
                  <span className="stat-label">
                    Power{' '}
                    <b>
                      {state.run.credits}
                      <small>/12</small>
                    </b>
                  </span>
                  <div
                    className="power-cells"
                    aria-label={`${state.run.credits} of 12 power remaining`}
                  >
                    {Array.from({ length: 12 }, (_, i) => (
                      <i
                        key={i}
                        className={i < state.run.credits ? 'charged' : ''}
                      />
                    ))}
                  </div>
                </div>
              )}
              {!collecting && (
                <div className="guess-stat">
                  <span className="stat-label">
                    Guesses{' '}
                    <b>
                      {MAX_GUESSES - state.run.guesses.length}
                      <small>/{MAX_GUESSES}</small>
                    </b>
                  </span>
                  <div className="guess-dots" aria-hidden="true">
                    {Array.from({ length: MAX_GUESSES }, (_, i) => (
                      <i
                        key={i}
                        className={
                          i < MAX_GUESSES - state.run.guesses.length
                            ? 'charged'
                            : ''
                        }
                      >
                        ◆
                      </i>
                    ))}
                  </div>
                </div>
              )}
              <div
                className="score-stat"
                title="−50 points per power spent. −150 per wrong guess."
              >
                <span className="stat-label">Score</span>
                <strong>{state.run.score.toLocaleString()}</strong>
              </div>
            </div>
          </section>
          {error && (
            <div className="error-banner" role="alert">
              <span>{error}</span>
              {retry ? (
                <button
                  onClick={() => void send(retry.path, retry.body)}
                  disabled={pending}
                >
                  Retry
                </button>
              ) : (
                <button onClick={() => setError('')} aria-label="Dismiss error">
                  ×
                </button>
              )}
            </div>
          )}
          {(collecting || ended) && (
            <div className="workbench-grid">
              <section
                className="instrument-panel panel"
                aria-label="Specimen and tools"
              >
                <div className="scene-stage">
                  <SpecimenModel
                    variant="workshop"
                    label={
                      ended
                        ? 'Revealed 3D specimen'
                        : 'Sealed 3D specimen and scan plane'
                    }
                    input={ended && observation ? observation.input : input}
                    blueprint={revealedBlueprint}
                    frames={activeFrames}
                    replayKey={replayKey}
                  />
                </div>
                {ended ? (
                  <div className="result-panel">
                    <h2>
                      {state.run.status === 'won'
                        ? 'You got it!'
                        : state.run.status === 'lost'
                          ? 'Out of guesses!'
                          : 'Mystery solved.'}
                    </h2>
                    <p>
                      Blueprint <b>{letter(answerIndex)}</b>
                      {state.run.status === 'won'
                        ? ` · ${state.run.score} points`
                        : ''}
                    </p>
                    <div className="result-actions">
                      <button
                        className="primary-button"
                        onClick={() => void copyResult()}
                      >
                        Copy result
                      </button>
                      {motionReplays.length > 0 && (
                        <button
                          className="secondary-button"
                          onClick={() => {
                            if (!activeFrames?.length && motionReplays[0])
                              setEvidenceIndex(
                                state.run.evidence.findIndex(
                                  (e) => e.id === motionReplays[0]?.evidenceId
                                ) + 1
                              );
                            setReplayKey((k) => k + 1);
                          }}
                        >
                          Replay ↻
                        </button>
                      )}
                      <button
                        className="secondary-button"
                        onClick={() => setConfirmReset(true)}
                      >
                        Play again
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="instrument-console">
                    <div
                      className="tool-selector"
                      role="group"
                      aria-label="Choose tool"
                    >
                      {state.puzzle.tools.map((item) => (
                        <button
                          key={item}
                          aria-pressed={tool === item}
                          className={`tool-button ${tool === item ? 'active' : ''}`}
                          onClick={() => setTool(item)}
                          disabled={pending}
                        >
                          <ToolIcon tool={item} />
                          {toolNames[item]}
                        </button>
                      ))}
                    </div>
                    <div className="control-area">
                      {tool === 'magnet' ? (
                        <>
                          <div
                            className="face-selector"
                            aria-label="Magnet face"
                          >
                            {faces.map((f) => (
                              <button
                                key={f}
                                aria-pressed={f === face}
                                className={f === face ? 'active' : ''}
                                onClick={() => setFace(f)}
                              >
                                {f.toUpperCase()}
                              </button>
                            ))}
                          </div>
                          <div className="sliders two">
                            <Slider
                              label="Across"
                              value={u}
                              onChange={setU}
                              min={-1}
                              max={1}
                              step={0.05}
                              suffix=""
                            />
                            <Slider
                              label="Height"
                              value={v}
                              onChange={setV}
                              min={-1}
                              max={1}
                              step={0.05}
                              suffix=""
                            />
                          </div>
                        </>
                      ) : (
                        <div
                          className={`sliders ${tool === 'scan' ? 'three' : 'two'}`}
                        >
                          <Slider
                            label="Turn"
                            value={yaw}
                            onChange={setYaw}
                            min={0}
                            max={359}
                          />
                          <Slider
                            label="Angle"
                            value={pitch}
                            onChange={setPitch}
                            min={-90}
                            max={90}
                          />
                          {tool === 'scan' && (
                            <Slider
                              label="Depth"
                              value={offset}
                              onChange={setOffset}
                              min={-1}
                              max={1}
                              step={0.05}
                              suffix=""
                            />
                          )}
                        </div>
                      )}
                      <div className="measure-row">
                        {existingReading >= 0 ? (
                          <button
                            className="text-button"
                            onClick={() => {
                              setEvidenceIndex(existingReading);
                              showPrintedMap();
                            }}
                          >
                            View reading ↗
                          </button>
                        ) : null}
                        <button
                          className="primary-button measure-button"
                          onClick={() =>
                            act('/api/action', { experiment: input })
                          }
                          disabled={
                            pending ||
                            existingReading >= 0 ||
                            state.run.credits < TOOL_COST[tool] ||
                            reserveScan
                          }
                        >
                          {pending
                            ? 'Testing…'
                            : existingReading >= 0
                              ? 'Recorded'
                              : tool === 'scan'
                                ? 'Print scan'
                                : toolNames[tool]}
                          <span className="button-cost">
                            −{TOOL_COST[tool]} ⚡
                          </span>
                        </button>
                      </div>
                      {reserveScan && (
                        <p className="low-power">
                          Save 2 power for your first scan.
                        </p>
                      )}
                      {state.run.credits < TOOL_COST[tool] && (
                        <p className="low-power">No power for this tool.</p>
                      )}
                    </div>
                  </div>
                )}
              </section>
              <aside
                ref={mapsAnchor}
                className="notebook-panel panel"
                aria-label="Printed maps"
              >
                <div className="panel-heading">
                  <h2>Maps</h2>
                </div>
                <EvidenceMaps
                  opening={state.puzzle.opening}
                  evidence={state.run.evidence}
                  index={evidenceIndex}
                  onSelect={setEvidenceIndex}
                />
              </aside>
            </div>
          )}
          {collecting && (
            <div className="phase-actions">
              <button
                className="primary-button"
                disabled={pending || !hasScan}
                onClick={() => setConfirmGuess(true)}
              >
                Ready to guess
              </button>
            </div>
          )}
          {!collecting && (
            <section
              className="blueprints-section"
              aria-label="Possible objects"
            >
              <div className="blueprints-heading">
                <h2>Which one fits?</h2>
                <button
                  className="secondary-button"
                  onClick={() => setMapsOpen(true)}
                >
                  Show maps
                </button>
              </div>
              <p className="blueprint-hint">Drag to rotate · Tap to choose</p>
              <div className="blueprint-grid">
                {state.puzzle.candidates.map((plan, index) => {
                  const eliminated =
                    state.run.guesses.includes(plan.id) &&
                    plan.id !== state.run.reveal?.targetId;
                  const answer = state.run.reveal?.targetId === plan.id;
                  return (
                    <button
                      key={plan.id}
                      className={`blueprint-card ${selected === plan.id ? 'selected' : ''} ${eliminated ? 'eliminated' : ''} ${answer ? 'answer' : ''}`}
                      onClick={() => setSelected(plan.id)}
                      disabled={pending || eliminated || ended}
                      aria-pressed={selected === plan.id}
                      aria-label={`Select ${plan.object ? plan.name : `object ${letter(index)}`}${eliminated ? ', ruled out' : ''}`}
                    >
                      <div className="blueprint-label">
                        <b>{plan.object ? plan.name : letter(index)}</b>
                        <span>
                          {eliminated
                            ? '×'
                            : answer
                              ? '✓'
                              : selected === plan.id
                                ? '●'
                                : ''}
                        </span>
                      </div>
                      <SpecimenModel
                        variant="blueprint"
                        blueprint={plan}
                        label={
                          plan.object ? plan.name : `3D object ${letter(index)}`
                        }
                      />
                    </button>
                  );
                })}
              </div>
              {!ended && (
                <div className="hypothesis-row">
                  <button
                    className="primary-button submit-button"
                    onClick={() => act('/api/guess', { candidateId: selected })}
                    disabled={
                      !selected ||
                      pending ||
                      state.run.guesses.includes(selected)
                    }
                  >
                    {pending ? 'Checking…' : 'Check'}
                  </button>
                </div>
              )}
            </section>
          )}
          <footer className="lab-footer">
            <button onClick={() => setLeaderboard(true)}>Leaderboard</button>
            {!ended && (
              <button onClick={() => setConfirmReveal(true)}>Reveal</button>
            )}
          </footer>
        </>
      )}
      {notice && (
        <div className="toast" role="status">
          {notice}
          <button
            onClick={() => setNotice('')}
            aria-label="Dismiss notification"
          >
            ×
          </button>
        </div>
      )}
      {modalOpen && (
        <div className="modal-backdrop" onClick={closeModals}>
          <section
            className={`modal ${mapsOpen ? 'maps-modal' : ''}`}
            role="dialog"
            aria-modal="true"
            aria-label={
              help
                ? 'How to play'
                : mapsOpen
                  ? 'Saved maps'
                  : confirmGuess
                    ? 'Ready to guess?'
                    : leaderboard
                      ? 'Leaderboard'
                      : confirmReset
                        ? 'Reset game'
                        : 'Reveal answer'
            }
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => {
              if (event.key !== 'Tab') return;
              const focusable =
                event.currentTarget.querySelectorAll<HTMLElement>(
                  'button:not(:disabled), input, select, [tabindex="0"]'
                );
              const first = focusable[0],
                last = focusable[focusable.length - 1];
              if (event.shiftKey && document.activeElement === first && last) {
                event.preventDefault();
                last.focus();
              } else if (
                !event.shiftKey &&
                document.activeElement === last &&
                first
              ) {
                event.preventDefault();
                first.focus();
              }
            }}
          >
            <button
              className="modal-close icon-button"
              onClick={closeModals}
              aria-label="Close dialog"
              autoFocus
            >
              ×
            </button>
            {help && (
              <>
                <h2>Find the hidden object.</h2>
                <ol className="guide-steps">
                  <li>
                    <b>1</b>
                    <span>
                      <strong>Perform scans</strong>
                      <small>
                        Angle the cutting plane to collect cross-sections.
                      </small>
                    </span>
                  </li>
                  <li>
                    <b>2</b>
                    <span>
                      <strong>Analyze</strong>
                      <small>
                        Leave the lab with enough scans to piece the puzzle
                        together. The more scans you take, the less points you
                        can get.
                      </small>
                    </span>
                  </li>
                  <li>
                    <b>3</b>
                    <span>
                      <strong>Hypothesize</strong>
                      <small>
                        Find familiar shapes in your scans (pray u took enough),
                        and chose the right one.
                      </small>
                    </span>
                  </li>
                </ol>
                <button className="primary-button wide" onClick={closeModals}>
                  Let's play
                </button>
              </>
            )}
            {leaderboard && (
              <>
                <h2>Leaderboard</h2>
                {!state?.run.ranked && (
                  <p>Replays and practice are unranked.</p>
                )}
                <div className="leaderboard-table">
                  {state?.leaderboard.length ? (
                    state.leaderboard.map((entry) => (
                      <div
                        key={`${entry.rank}-${entry.username}`}
                        className="leaderboard-row"
                      >
                        <span>{entry.rank}</span>
                        <strong>{entry.username}</strong>
                        <span>{entry.score}</span>
                      </div>
                    ))
                  ) : (
                    <p className="leaderboard-empty">No solves yet.</p>
                  )}
                </div>
                {state?.streak ? <p>{state.streak}-day streak ✦</p> : null}
              </>
            )}
            {mapsOpen && state && (
              <>
                <h2>Maps</h2>
                <EvidenceMaps
                  opening={state.puzzle.opening}
                  evidence={state.run.evidence}
                  index={evidenceIndex}
                  onSelect={setEvidenceIndex}
                />
              </>
            )}
            {confirmGuess && state && (
              <>
                <h2>Ready to guess the object?</h2>
                <p>
                  You have <strong>{state.run.score} points</strong> left. You
                  can get more intel, but you’ll get fewer points for guessing
                  right.
                </p>
                <p className="lock-note">
                  Once you leave the lab, you can't take any more scans.
                </p>
                <div className="confirm-actions">
                  <button
                    className="secondary-button"
                    disabled={pending}
                    onClick={closeModals}
                  >
                    waitttt go back
                  </button>
                  <button
                    className="primary-button"
                    disabled={pending}
                    onClick={() => act('/api/commit')}
                  >
                    {pending ? 'Leaving…' : 'leave lab'}
                  </button>
                </div>
              </>
            )}
            {confirmReveal && (
              <>
                <h2>Look inside?</h2>
                <p>This ends your run.</p>
                <div className="confirm-actions">
                  <button
                    className="secondary-button"
                    onClick={() => setConfirmReveal(false)}
                  >
                    Keep playing
                  </button>
                  <button
                    className="primary-button"
                    disabled={pending}
                    onClick={() => act('/api/reveal')}
                  >
                    Reveal
                  </button>
                </div>
              </>
            )}
            {confirmReset && (
              <>
                <h2>Start over?</h2>
                <p>
                  12 power. 3 guesses.
                  <br />
                  {mode === 'daily'
                    ? 'This replay will be unranked.'
                    : 'Your current notes will be cleared.'}
                </p>
                <div className="confirm-actions">
                  <button
                    className="secondary-button"
                    onClick={() => setConfirmReset(false)}
                  >
                    Cancel
                  </button>
                  <button
                    className="primary-button"
                    disabled={pending}
                    onClick={() => act('/api/reset')}
                  >
                    Reset
                  </button>
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </main>
  );
};
const root = document.getElementById('root');
if (root)
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
