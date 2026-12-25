// The saved game as text: a versioned envelope with the durable progress only. Pure: no
// storage, DOM or clock. Stored text is never trusted; every field is checked on the way in.
//
// A journey is saved as its record: the choices, the loadout, the seed, the time it set out and
// what was decided on each turn of the party so far. Nothing computed from them is stored: the
// events, the health and the turn the battle waits on are fought again from the record, so the
// save cannot tell one battle in its record and another beside it.
//
// While the battle is under way the record is unclaimed and the game reopens on the same turn,
// however long it was closed. The decision that ends the battle, or leaving the rest of it to
// the party, claims the journey: from that moment the game is saved as its outcome, with the
// claimed record and the clue it earned in the same text, and reopens on the result step. A
// claimed record is never resolved again.
//
// The seed is drawn anew for every expedition. It identifies neither the person nor the device.

import { CONTENT_REVISION } from '../content/first-scene';
import { playExpedition } from '../expedition';
import type { Battle, Chapter } from '../expedition';
import { isJourney } from '../expedition/journey';
import type { Journey } from '../expedition/journey';
import { battleConfig, battleOf, expeditionOf, fightOn, initialState, settle } from '../scene/state';
import type { Cast, SceneState, Step } from '../scene/state';

export const SAVE_VERSION = 4;

type SavedStep = Step;

/** The exact shape of a version 4 save. */
export type SaveEnvelope = {
  readonly version: typeof SAVE_VERSION;
  /** Revision of the content and simulation numbers the game was saved with. */
  readonly contentRevision: number;
  readonly chapterId: string;
  readonly step: SavedStep;
  /** The last chosen route. Set on the preparation, combat and result steps. */
  readonly routeId: string | null;
  /** The last chosen preparation; `null` is also the choice of leaving unprepared. */
  readonly preparationId: string | null;
  /** Seed of the expedition shown on the result step; `null` on every other step. */
  readonly seed: number | null;
  /**
   * Unclaimed on the combat step. Claimed on the result step, where it is `null` only for a
   * result saved before journeys existed. `null` on every other step.
   */
  readonly journey: Journey | null;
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

const migrations: Migrations = {
  // Version 1 had no journeys: its expeditions were decided on setting out, so none is under way.
  1: (fields) => ({ ...fields, journey: null }),
  // Version 2 had no loadouts: its parties set out with nothing, so that is what its journey records.
  2: (fields) => ({
    ...fields,
    journey: isFields(fields['journey']) ? { ...fields['journey'], loadout: [] } : fields['journey'],
  }),
  // Version 3 had a timed wait and battles that nobody steered: its journeys had a duration and
  // no decisions. A party that was away, or back and not received, had not fought yet, so it
  // reopens on its battle with nothing decided, however long the wait still was. A received
  // one fought by itself from the first turn, which is what a claimed record without decisions tells.
  3: ({ step, journey, ...fields }) => ({
    ...fields,
    step: step === 'away' ? 'combat' : step,
    journey: isFields(journey) ? withoutDuration(journey) : journey,
  }),
};
const savedSteps: readonly unknown[] = ['intro', 'routes', 'preparation', 'combat', 'result'] satisfies SavedStep[];
const requiredKeys = ['version', 'chapterId', 'step', 'routeId', 'preparationId', 'seed', 'journey', 'clueIds'];
const journeyKeys = ['routeId', 'preparationId', 'loadout', 'seed', 'startedAt', 'decisions', 'claimedAt'];
/** Saves written before the content revision existed lack it; they count as another revision. */
const envelopeKeys = [...requiredKeys, 'contentRevision'];
const corrupt = { ok: false, reason: 'corrupt' } as const;
const unknownContent = { ok: false, reason: 'unknown-content' } as const;
const unsupportedVersion = { ok: false, reason: 'unsupported-version' } as const;

function isFields(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A version 3 journey as a version 4 one: the wait it took is gone, and nothing was decided on it. */
function withoutDuration(journey: Fields): Fields {
  return { ...Object.fromEntries(Object.entries(journey).filter(([key]) => key !== 'durationMs')), decisions: [] };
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

/** A complete and consistent journey with no field added. */
function isJourneyOrNull(value: unknown): value is Journey | null {
  return value === null || (isJourney(value) && Object.keys(value).every((key) => journeyKeys.includes(key)));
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

  const { contentRevision, chapterId, step, routeId, preparationId, seed, journey, clueIds } = fields;

  return isRevisionOrAbsent(contentRevision) &&
    typeof chapterId === 'string' &&
    isSavedStep(step) &&
    isIdOrNull(routeId) &&
    isIdOrNull(preparationId) &&
    (seed === null || isSeed(seed)) &&
    isJourneyOrNull(journey) &&
    isIdList(clueIds)
    ? { contentRevision, chapterId, step, routeId, preparationId, seed, journey, clueIds }
    : null;
}

/** Every stored id must still exist in the chapter as it is today. */
function isKnownContent(cast: Cast, { chapterId, routeId, preparationId, journey, clueIds }: Envelope) {
  const { chapter } = cast;

  return (
    chapterId === chapter.id &&
    (routeId === null || chapter.routes.some(({ id }) => id === routeId)) &&
    (preparationId === null || chapter.preparations.some(({ id }) => id === preparationId)) &&
    (journey === null || isKnownLoadout(cast, journey)) &&
    clueIds.every((clueId) => isKnownClue(chapter, clueId))
  );
}

function hasAll(entries: readonly { readonly id: string }[], ids: readonly string[]) {
  return ids.every((id) => entries.some((entry) => entry.id === id));
}

/** Every member, skill and item of the loadout must still exist; the simulation rejects the others. */
function isKnownLoadout({ party, skills = [], equipment = [] }: Cast, { loadout }: Journey) {
  return loadout.every(
    ({ memberId, skillIds, equipmentIds }) =>
      hasAll(party, [memberId]) && hasAll(skills, skillIds) && hasAll(equipment, equipmentIds),
  );
}

function isKnownClue(chapter: Chapter, clueId: string) {
  return chapter.routes.some(({ reward }) => reward.clueId === clueId);
}

/** Whether the step goes with the choices and the seed stored beside it. */
function hasCoherentStep({ step, routeId, preparationId, seed }: Envelope) {
  // Only the result step has an expedition behind it, and it needs the route it took.
  if ((step === 'result') !== (seed !== null) || (step !== 'intro' && step !== 'routes' && routeId === null)) {
    return false;
  }

  // Nothing has been chosen yet on the intro.
  return step !== 'intro' || (routeId === null && preparationId === null);
}

/** The battle is under way exactly while its journey is unclaimed, and only a result keeps a claimed one. */
function hasCoherentJourney({ step, journey }: Envelope) {
  if (journey === null) {
    return step !== 'combat';
  }

  return step === (journey.claimedAt === null ? 'combat' : 'result');
}

/** The journey is the expedition of its step, so it tells the same choices and seed. Only it holds the loadout. */
function tellsSameExpedition({ routeId, preparationId, seed }: Envelope, journey: Journey) {
  return (
    journey.routeId === routeId && journey.preparationId === preparationId && (seed === null || journey.seed === seed)
  );
}

type Fought = { readonly journey: Journey | null; readonly battle: Battle | null };

/**
 * The battle that the save records, fought again, with its journey: no battle when no
 * expedition has set out on its step. Throws on a record that tells no battle.
 */
function battleIn(cast: Cast, { routeId, preparationId, seed, journey }: Envelope): Fought {
  // Nothing was decided yet: as on setting out, a battle that ends before the party has a turn
  // is claimed there and then. A save of a version that waited may hold such a journey.
  if (journey?.claimedAt === null && journey.decisions.length === 0) {
    return fightOn(cast, journey, journey.startedAt);
  }

  if (journey) {
    return { journey, battle: battleOf(cast, journey) };
  }

  // A result saved before journeys existed has none: its party had taken nothing and fought by itself.
  const battle =
    routeId === null || seed === null
      ? null
      : playExpedition(expeditionOf(cast, { routeId, preparationId, loadout: [], seed }), [], true);

  return { journey, battle };
}

/** The state that a checked save tells, with its battle fought again from the record. */
function reopen(cast: Cast, envelope: Envelope): Decoded {
  const { contentRevision, step, routeId, preparationId, seed, clueIds } = envelope;
  const sameRevision = contentRevision === CONTENT_REVISION;
  const dropped: Decoded = { ok: true, state: { ...initialState, clueIds } };

  // With other numbers the seed could tell another outcome than the one the player saw, and
  // contradict the clues already earned. The result is dropped; the clues are kept.
  if (step === 'result' && !sameRevision) {
    return dropped;
  }

  let fought: Fought;

  try {
    fought = battleIn(cast, envelope);
  } catch {
    // The record tells no battle: a decision that its turn did not offer, one too many, or a
    // battle that is over and was not claimed. With other numbers that is expected of a battle
    // left under way, which is then dropped like a result; with these numbers the save was edited.
    return sameRevision ? corrupt : dropped;
  }

  const { journey, battle } = fought;
  const state: SceneState = { ...initialState, step, routeId, preparationId, journey, clueIds };

  if (!battle) {
    return { ok: true, state };
  }

  // The battle is shown as far as it was fought. Playing a finished one to its end also grants
  // its clue, as the first time.
  const shown = settle({
    ...state,
    step: 'combat',
    seed: journey?.seed ?? seed,
    battle,
    played: battle.events.length,
  });

  // A battle found under way waits for the player on the turn it was left at.
  return { ok: true, state: shown.step === 'combat' ? { ...shown, mode: battleConfig.resumedMode } : shown };
}

function restore(cast: Cast, fields: Fields): Decoded {
  const { chapter } = cast;
  const envelope = readEnvelope(fields);

  if (!envelope || !hasCoherentStep(envelope) || !hasCoherentJourney(envelope)) {
    return corrupt;
  }

  const { contentRevision, chapterId, journey, clueIds } = envelope;

  if (!isKnownContent(cast, envelope)) {
    // Ids are expected to go when the content is revised. A save of this chapter from another
    // revision then reopens on the intro with the clues that still exist, rather than be lost.
    return contentRevision === CONTENT_REVISION || chapterId !== chapter.id
      ? unknownContent
      : { ok: true, state: { ...initialState, clueIds: clueIds.filter((clueId) => isKnownClue(chapter, clueId)) } };
  }

  return journey && !tellsSameExpedition(envelope, journey) ? corrupt : reopen(cast, envelope);
}

export function encode({ chapter }: Cast, state: SceneState): string {
  // A battle that is over is saved as its outcome even while it is still played back; on any
  // other step this changes nothing.
  const settled = settle(state);
  // A combat without a journey cannot be fought on and does not happen; it falls back to the route choice.
  const step = settled.step === 'combat' && !settled.journey ? 'routes' : settled.step;
  const hasJourney = step === 'combat' || step === 'result';
  const envelope: SaveEnvelope = {
    version: SAVE_VERSION,
    contentRevision: CONTENT_REVISION,
    chapterId: chapter.id,
    step,
    routeId: settled.routeId,
    preparationId: settled.preparationId,
    seed: step === 'result' ? settled.seed : null,
    journey: hasJourney ? settled.journey : null,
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
