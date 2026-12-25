// The saved game as text: a versioned envelope with the durable progress only. Pure: no
// storage, DOM or clock. Stored text is never trusted; every field is checked on the way in.
//
// A combat in progress is not saved. The expedition is decided the moment the party sets
// out, so a game closed during the combat is saved as its outcome and reopens on the result
// step. The events are not stored either: the seed and the choices compute them again.
//
// The seed is drawn anew for every expedition. It identifies neither the person nor the device.

import { CONTENT_REVISION } from '../content/first-scene';
import { simulateExpedition } from '../expedition';
import type { Chapter } from '../expedition';
import { initialState, reduce } from '../scene/state';
import type { Cast, SceneState, Step } from '../scene/state';

export const SAVE_VERSION = 1;

type SavedStep = Exclude<Step, 'combat'>;

/** The exact shape of a version 1 save. */
export type SaveEnvelope = {
  readonly version: typeof SAVE_VERSION;
  /** Revision of the content and simulation numbers the game was saved with. */
  readonly contentRevision: number;
  readonly chapterId: string;
  readonly step: SavedStep;
  /** The last chosen route. Set on the preparation and result steps. */
  readonly routeId: string | null;
  /** The last chosen preparation; `null` is also the choice of leaving unprepared. */
  readonly preparationId: string | null;
  /** Seed of the expedition shown on the result step; `null` on every other step. */
  readonly seed: number | null;
  /** Clues in the order they were found. A route is completed once its clue is here. */
  readonly clueIds: readonly string[];
};

export type RejectReason = 'corrupt' | 'unknown-content' | 'unsupported-version';

export type Decoded =
  { readonly ok: true; readonly state: SceneState } | { readonly ok: false; readonly reason: RejectReason };

type Fields = Readonly<Record<string, unknown>>;

/**
 * `migrations[n]` turns the fields of a version `n` save into those of version `n + 1`.
 * Its input is as untrusted as any stored text; the result is validated afterwards.
 */
export type Migrations = Readonly<Record<number, (fields: Fields) => Fields>>;

type Migrated =
  | { readonly ok: true; readonly fields: Fields }
  | { readonly ok: false; readonly reason: 'corrupt' | 'unsupported-version' };

/** Version 1 is the first format, so there is nothing to migrate from yet. */
const migrations: Migrations = {};
const savedSteps: readonly unknown[] = ['intro', 'routes', 'preparation', 'result'] satisfies SavedStep[];
const requiredKeys = ['version', 'chapterId', 'step', 'routeId', 'preparationId', 'seed', 'clueIds'];
/** Saves written before the content revision existed lack it; they count as another revision. */
const envelopeKeys = [...requiredKeys, 'contentRevision'];
const corrupt = { ok: false, reason: 'corrupt' } as const;
const unknownContent = { ok: false, reason: 'unknown-content' } as const;
const unsupportedVersion = { ok: false, reason: 'unsupported-version' } as const;

function isFields(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isSavedStep(value: unknown): value is SavedStep {
  return savedSteps.includes(value);
}

function isIdOrNull(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function isSeed(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 0xff_ff_ff_ff;
}

/** Absent, never `null`: JSON has no `undefined`, so that is what a missing field reads as. */
function isRevisionOrAbsent(value: unknown): value is number | undefined {
  return value === undefined || Number.isSafeInteger(value);
}

function isIdList(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.every((id) => typeof id === 'string') && new Set(value).size === value.length;
}

/**
 * Brings saved fields up to `target`, one version at a time. A save from a newer game, or
 * from a version with no migration left, is unsupported rather than guessed at.
 */
export function migrate(saved: Fields, target: number, steps: Migrations): Migrated {
  const { version } = saved;

  if (typeof version !== 'number' || !Number.isSafeInteger(version) || version < 1) {
    return corrupt;
  }

  if (version > target) {
    return unsupportedVersion;
  }

  let fields = saved;

  for (let from = version; from < target; from += 1) {
    if (!Object.hasOwn(steps, from)) {
      return unsupportedVersion;
    }

    fields = { ...steps[from](fields), version: from + 1 };
  }

  return { ok: true, fields };
}

type Envelope = Omit<SaveEnvelope, 'contentRevision' | 'version'> & { readonly contentRevision: number | undefined };

/** Checks the type of every field, and that no field is missing or added. */
function readEnvelope(fields: Fields): Envelope | null {
  if (
    Object.keys(fields).some((key) => !envelopeKeys.includes(key)) ||
    requiredKeys.some((key) => !Object.hasOwn(fields, key))
  ) {
    return null;
  }

  const { contentRevision, chapterId, step, routeId, preparationId, seed, clueIds } = fields;

  return isRevisionOrAbsent(contentRevision) &&
    typeof chapterId === 'string' &&
    isSavedStep(step) &&
    isIdOrNull(routeId) &&
    isIdOrNull(preparationId) &&
    (seed === null || isSeed(seed)) &&
    isIdList(clueIds)
    ? { contentRevision, chapterId, step, routeId, preparationId, seed, clueIds }
    : null;
}

/** Every stored id must still exist in the chapter as it is today. */
function isKnownContent(chapter: Chapter, { chapterId, routeId, preparationId, clueIds }: Envelope) {
  return (
    chapterId === chapter.id &&
    (routeId === null || chapter.routes.some(({ id }) => id === routeId)) &&
    (preparationId === null || chapter.preparations.some(({ id }) => id === preparationId)) &&
    clueIds.every((clueId) => chapter.routes.some(({ reward }) => reward.clueId === clueId))
  );
}

function restore({ chapter, party }: Cast, fields: Fields): Decoded {
  const envelope = readEnvelope(fields);

  if (!envelope) {
    return corrupt;
  }

  const { contentRevision, step, routeId, preparationId, seed, clueIds } = envelope;

  // Only the result step has an expedition behind it, and it needs the route it took.
  if ((step === 'result') !== (seed !== null) || (step !== 'intro' && step !== 'routes' && routeId === null)) {
    return corrupt;
  }

  // Nothing has been chosen yet on the intro.
  if (step === 'intro' && (routeId !== null || preparationId !== null)) {
    return corrupt;
  }

  if (!isKnownContent(chapter, envelope)) {
    return unknownContent;
  }

  const state: SceneState = { step, routeId, preparationId, result: null, seed: null, played: 0, clueIds };

  if (seed === null || routeId === null) {
    return { ok: true, state };
  }

  // With other numbers the seed could tell another outcome than the one the player saw, and
  // contradict the clues already earned. The result is dropped; the clues are kept.
  if (contentRevision !== CONTENT_REVISION) {
    return { ok: true, state: { ...initialState, clueIds } };
  }

  const result = simulateExpedition({ chapter, party, routeId, preparationId, seed });

  // Playing the computed expedition to its end also grants its clue, as the first time.
  return { ok: true, state: reduce({ ...state, step: 'combat', seed, result }, { type: 'skip' }) };
}

export function encode({ chapter }: Cast, state: SceneState): string {
  // A combat in progress is saved as its outcome; on any other step this changes nothing.
  const settled = reduce(state, { type: 'skip' });
  // A combat without a result cannot be settled and does not happen; it falls back to the route choice.
  const step = settled.step === 'combat' ? 'routes' : settled.step;
  const envelope: SaveEnvelope = {
    version: SAVE_VERSION,
    contentRevision: CONTENT_REVISION,
    chapterId: chapter.id,
    step,
    routeId: settled.routeId,
    preparationId: settled.preparationId,
    seed: step === 'result' ? settled.seed : null,
    clueIds: settled.clueIds,
  };

  return JSON.stringify(envelope);
}

export function decode(cast: Cast, text: string): Decoded {
  let parsed: unknown;

  try {
    parsed = JSON.parse(text);
  } catch {
    return corrupt;
  }

  if (!isFields(parsed)) {
    return corrupt;
  }

  const migrated = migrate(parsed, SAVE_VERSION, migrations);

  return migrated.ok ? restore(cast, migrated.fields) : migrated;
}
