import type { ObjectModel } from './objects.ts';
export type Vec3 = [number, number, number];
export type TrackNode = { id: string; position: Vec3 };
export type TrackEdge = {
  id: string;
  from: string;
  to: string;
  radius: number;
};
export type Blueprint = {
  id: string;
  name: string;
  nodes: TrackNode[];
  edges: TrackEdge[];
  home: string;
  object?: ObjectModel;
};
export type Tool = 'scan' | 'tilt' | 'magnet';
export type ScanInput = {
  tool: 'scan';
  yaw: number;
  pitch: number;
  offset: number;
};
export type TiltInput = { tool: 'tilt'; yaw: number; pitch: number };
export type MagnetInput = {
  tool: 'magnet';
  face: 'x+' | 'x-' | 'y+' | 'y-' | 'z+' | 'z-';
  u: number;
  v: number;
};
export type ExperimentInput = ScanInput | TiltInput | MagnetInput;
export type Impact = { time: number; intensity: number };
export type ScanEvidence = {
  tool: 'scan';
  size: number;
  pixels: number[];
  input: ScanInput;
  subject?: 'object';
};
export type TiltEvidence = {
  tool: 'tilt';
  impacts: Impact[];
  settled: boolean;
  input: TiltInput;
};
export type MagnetEvidence = {
  tool: 'magnet';
  pull: number[];
  impacts: Impact[];
  input: MagnetInput;
};
export type Observation = ScanEvidence | TiltEvidence | MagnetEvidence;
export type Evidence = { id: string; cost: number; observation: Observation };
export type ReplayFrame = { time: number; position: Vec3 };
export type Reveal = {
  targetId: string;
  replays: { evidenceId: string; frames: ReplayFrame[] }[];
};
export type PuzzlePublic = {
  id: string;
  date: string;
  number: number;
  tools: Tool[];
  candidates: Blueprint[];
  opening: ScanEvidence;
  difficulty: string;
};
export type GameMode = 'daily' | 'practice';
export type RunStatus = 'playing' | 'won' | 'lost' | 'revealed';
export type Run = {
  id: string;
  revision: number;
  mode: GameMode;
  ranked: boolean;
  credits: number;
  score: number;
  wrongGuesses: number;
  guesses: string[];
  status: RunStatus;
  phase: 'collecting' | 'guessing';
  evidence: Evidence[];
  reveal?: Reveal;
};
export type LeaderboardEntry = {
  rank: number;
  username: string;
  score: number;
  experiments: number;
};
export type GameState = {
  puzzle: PuzzlePublic;
  run: Run;
  username: string;
  environment: 'reddit' | 'local';
  leaderboard: LeaderboardEntry[];
  streak: number;
};
export type ActionRequest = {
  runId: string;
  revision: number;
  actionId: string;
  experiment: ExperimentInput;
};
export type GuessRequest = {
  runId: string;
  revision: number;
  actionId: string;
  candidateId: string;
};
export type RevealRequest = {
  runId: string;
  revision: number;
  actionId: string;
};
export type ApiError = { error: string; state?: GameState };
export const TOOL_COST: Record<Tool, number> = { scan: 2, tilt: 1, magnet: 2 };
export const STARTING_CREDITS = 12;
export const WRONG_GUESS_PENALTY = 150;
export const MAX_GUESSES = 3;
