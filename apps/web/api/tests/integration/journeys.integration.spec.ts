import { randomUUID } from 'node:crypto';

import { gameJourneys } from '@visomi-stack/backend-db';
import { eq, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';

import { maxUnclaimedJourneys } from '../../src/journeys/service';

import { authenticationFixture, password } from './support/auth';

const f = authenticationFixture();
const choice = { routeId: 'synthetic-route', preparationId: 'synthetic-preparation' };
const hour = 3_600_000;

type Browser = Awaited<ReturnType<typeof f.client>>;

async function send(browser: Browser, method: string, path = '', body?: unknown, headers?: Record<string, string>) {
  const response = await fetch(`${f.origin}/journeys${path}`, {
    method,
    headers: {
      cookie: browser.cookie,
      origin: f.origin,
      'x-csrf-token': browser.csrf,
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...headers,
    },
    ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
  });

  const data = await response.json();

  return { status: response.status, data, cache: response.headers.get('cache-control') };
}

/** Moves the journey's departure into the past with the database clock, as if the time had passed. */
async function elapse(id: string, milliseconds: number) {
  await f.db
    .update(gameJourneys)
    .set({ startedAt: sql`now() - ${milliseconds} * interval '1 millisecond'` })
    .where(eq(gameJourneys.id, id));
}

describe('server-resolved journeys', () => {
  it('starts with the server clock and seed, and reports the server-computed time away', async () => {
    const { browser, userId } = await f.signup();
    const before = Date.now();
    const started = await send(browser, 'POST', '', { ...choice, preparationId: null });

    expect(started.status).toBe(201);
    expect(started.cache).toBe('no-store');
    expect(started.data.journey).toEqual({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      routeId: 'synthetic-route',
      preparationId: null,
      seed: expect.any(Number),
      startedAt: expect.any(String),
      claimedAt: null,
      awayMs: 0,
    });
    expect(Number.isInteger(started.data.journey.seed)).toBe(true);
    expect(started.data.journey.seed).toBeGreaterThanOrEqual(0);
    expect(started.data.journey.seed).toBeLessThanOrEqual(0xff_ff_ff_ff);
    // Loose bounds: the database clock decides, not this process.
    expect(Math.abs(Date.parse(started.data.journey.startedAt) - before)).toBeLessThan(60_000);

    const { id } = started.data.journey;
    const [row] = await f.db.select().from(gameJourneys).where(eq(gameJourneys.id, id));

    expect(row).toMatchObject({ userId, routeId: 'synthetic-route', preparationId: null, claimedAt: null });

    // Longer than a 32-bit count of milliseconds: time away has no limit.
    await elapse(id, 40 * 24 * hour);

    const read = await send(browser, 'GET', `/${id}`);

    expect(read.status).toBe(200);
    expect(read.data.journey.claimedAt).toBeNull();
    expect(read.data.journey.awayMs).toBeGreaterThanOrEqual(40 * 24 * hour);
    expect(read.data.journey.awayMs).toBeLessThan(40 * 24 * hour + 60_000);
  });

  it('resolves a journey once, at any time, and returns the same claimed record to every retry', async () => {
    const { browser } = await f.signup();
    const immediate = await send(browser, 'POST', '', choice);
    const now = await send(browser, 'POST', `/${immediate.data.journey.id}/claim`, {});

    expect(now.status).toBe(200);
    expect(now.data.resolved).toBe(true);
    expect(now.data.journey.claimedAt).not.toBeNull();

    const started = await send(browser, 'POST', '', choice);
    const { id, seed } = started.data.journey;

    await elapse(id, 2 * hour);

    const first = await send(browser, 'POST', `/${id}/claim`, {});

    expect(first.status).toBe(200);
    expect(first.data.resolved).toBe(true);
    expect(first.data.journey).toMatchObject({ id, seed, ...choice });
    expect(first.data.journey.awayMs).toBeGreaterThanOrEqual(2 * hour);
    expect(first.data.journey.awayMs).toBeLessThan(2 * hour + 60_000);
    expect(Date.parse(first.data.journey.claimedAt) - Date.parse(first.data.journey.startedAt)).toBeGreaterThanOrEqual(
      first.data.journey.awayMs - 1,
    );

    // Time away stops at the claim, so later reads and retries repeat the same record.
    for (let attempt = 0; attempt < 2; attempt++) {
      const retry = await send(browser, 'POST', `/${id}/claim`, {});

      expect(retry.status).toBe(200);
      expect(retry.data).toEqual({ journey: first.data.journey, resolved: false });
    }

    const read = await send(browser, 'GET', `/${id}`);

    expect(read.data.journey).toEqual(first.data.journey);
  });

  it('lets exactly one of several simultaneous claims resolve the journey', async () => {
    const { browser } = await f.signup();
    const started = await send(browser, 'POST', '', choice);
    const { id } = started.data.journey;
    const claims = await Promise.all(Array.from({ length: 12 }, () => send(browser, 'POST', `/${id}/claim`, {})));

    expect(claims.map(({ status }) => status)).toEqual(Array(12).fill(200));
    expect(claims.filter(({ data }) => data.resolved)).toHaveLength(1);

    const winner = claims.find(({ data }) => data.resolved)!;

    expect(winner.data.journey.claimedAt).not.toBeNull();

    // Every other caller sees the record the winner stored, not a second claim.
    for (const claim of claims) {
      expect(claim.data.journey).toEqual(winner.data.journey);
    }
  });

  it('allows one unclaimed journey per account, also for simultaneous starts', async () => {
    const { browser, userId } = await f.signup();
    const starts = await Promise.all(Array.from({ length: 12 }, () => send(browser, 'POST', '', choice)));
    const created = starts.filter(({ status }) => status === 201);
    const refused = starts.filter(({ status }) => status === 409);

    expect(created).toHaveLength(maxUnclaimedJourneys);
    expect(refused).toHaveLength(12 - maxUnclaimedJourneys);
    expect(refused[0].data).toEqual({ error: 'journey_limit_reached' });

    const { id } = created[0].data.journey;
    const stored = await f.db.select().from(gameJourneys).where(eq(gameJourneys.userId, userId));

    expect(stored.map((row) => row.id)).toEqual([id]);

    const claimed = await send(browser, 'POST', `/${id}/claim`, {});

    expect(claimed.data.resolved).toBe(true);

    const next = await send(browser, 'POST', '', choice);

    expect(next.status).toBe(201);
    expect(next.data.journey.id).not.toBe(id);

    const listed = await send(browser, 'GET');

    expect(listed.status).toBe(200);
    expect(listed.data.journeys.map((journey: { id: string }) => journey.id)).toEqual([next.data.journey.id, id]);
  });

  it('lists only the newest journeys', async () => {
    const { browser, userId } = await f.signup();

    await f.db.insert(gameJourneys).values(
      Array.from({ length: 21 }, (_, age) => ({
        userId,
        ...choice,
        seed: age,
        startedAt: new Date(Date.now() - (age + 1) * hour),
        claimedAt: new Date(Date.now() - age * hour - 60_000),
      })),
    );

    const listed = await send(browser, 'GET');

    expect(listed.data.journeys.map((journey: { seed: number }) => journey.seed)).toEqual(
      Array.from({ length: 20 }, (_, age) => age),
    );
  });

  it('keeps accounts apart: another account cannot read, list or claim a journey', async () => {
    const owner = await f.signup();
    const other = await f.signup();
    const started = await send(owner.browser, 'POST', '', choice);
    const { id } = started.data.journey;
    const read = await send(other.browser, 'GET', `/${id}`);
    const claim = await send(other.browser, 'POST', `/${id}/claim`, {});
    const listed = await send(other.browser, 'GET');

    expect(read).toMatchObject({ status: 404, data: { error: 'journey_not_found' } });
    expect(claim).toMatchObject({ status: 404, data: { error: 'journey_not_found' } });
    expect(listed.data).toEqual({ journeys: [] });

    // The other account's limit is its own, and its attempt claimed nothing.
    const own = await send(other.browser, 'POST', '', choice);

    expect(own.status).toBe(201);

    const [row] = await f.db.select().from(gameJourneys).where(eq(gameJourneys.id, id));

    expect(row.claimedAt).toBeNull();

    const resolved = await send(owner.browser, 'POST', `/${id}/claim`, {});

    expect(resolved.data.resolved).toBe(true);

    const missing = await send(owner.browser, 'POST', `/${randomUUID()}/claim`, {});

    expect(missing.status).toBe(404);
  });

  it('requires a verified session and the CSRF proof, and rejects malformed requests', async () => {
    const anonymous = await f.client();
    const unverified = await f.client();
    const pending = await unverified.call('POST', '/password/sign-up', {
      email: `${randomUUID()}@example.test`,
      password,
    });
    const { browser } = await f.signup();

    expect(pending.data.access).toBe('unverified');

    for (const [method, path, body] of [
      ['GET', '', undefined],
      ['POST', '', choice],
    ] as const) {
      const refused = await send(unverified, method, path, body);

      expect(refused, `${method} ${path}`).toMatchObject({
        status: 403,
        data: { error: 'account_verification_required' },
      });
    }

    for (const [method, path, body] of [
      ['GET', '', undefined],
      ['POST', '', choice],
      ['GET', `/${randomUUID()}`, undefined],
      ['POST', `/${randomUUID()}/claim`, {}],
    ] as const) {
      const refused = await send(anonymous, method, path, body);

      expect(refused.status, `${method} ${path}`).toBe(401);
    }

    const forged = await send(browser, 'POST', '', choice, { 'x-csrf-token': 'synthetic-wrong-token' });
    const foreign = await send(browser, 'POST', '', choice, { origin: 'https://other.example.test' });

    expect(forged).toMatchObject({ status: 403, data: { error: 'csrf_invalid' } });
    expect(foreign).toMatchObject({ status: 403, data: { error: 'csrf_invalid' } });

    for (const body of [
      {},
      { routeId: '', preparationId: null },
      { routeId: 'synthetic-route' },
      { routeId: 'x'.repeat(65), preparationId: null },
      { routeId: 'synthetic route', preparationId: null },
      { routeId: 'synthetic-route', preparationId: '' },
      { routeId: 'synthetic-route', preparationId: null, seed: 1 },
      { routeId: 'synthetic-route', preparationId: null, startedAt: 0 },
      '{',
    ]) {
      const invalid = await send(browser, 'POST', '', body);

      expect(invalid, JSON.stringify(body)).toMatchObject({ status: 400, data: { error: 'request_invalid' } });
    }

    const malformedId = await send(browser, 'GET', '/not-a-journey');
    const unexpectedBody = await send(browser, 'POST', `/${randomUUID()}/claim`, { now: 0 });

    expect(malformedId.status).toBe(400);
    expect(unexpectedBody.status).toBe(400);

    const listed = await send(browser, 'GET');

    expect(listed.data).toEqual({ journeys: [] });
  });
});
