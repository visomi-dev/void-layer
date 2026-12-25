import { defineRoute } from '@visomi-stack/web-backend-shared';
import { z } from 'zod';

import { commonErrors, cookieSecurity, csrfSecurity, emptyBody, identityParams } from '../auth/shared/contracts';

export const journeysPath = '/journeys';

// The server does not know the game content yet, so an id is only checked for shape: a short
// slug. Whether the route or preparation exists is not verified here.
const contentId = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/);

const journeySchema = z.strictObject({
  id: z.uuid(),
  routeId: contentId,
  preparationId: contentId.nullable(),
  seed: z.int().min(0).max(0xff_ff_ff_ff).meta({ description: 'Unsigned 32-bit seed chosen by the server.' }),
  startedAt: z.iso.datetime().meta({ description: 'Server time at which the journey set out.' }),
  claimedAt: z.iso.datetime().nullable().meta({ description: 'Server time of the one claim that resolved it.' }),
  awayMs: z
    .int()
    .min(0)
    .meta({ description: 'Server-computed time away: from the start to the claim, or to now while unclaimed.' }),
});

const json = (description: string, schema: z.ZodType) => ({
  description,
  content: { 'application/json': { schema } },
});
const tags = ['journeys'];

export const journeysContracts = {
  start: defineRoute({
    method: 'post',
    path: '/',
    operationId: 'journeys_start',
    summary: 'Start a journey with the server clock and a server-chosen seed',
    tags,
    security: csrfSecurity,
    request: z.object({ body: z.strictObject({ routeId: contentId, preparationId: contentId.nullable() }) }),
    responses: {
      ...commonErrors,
      201: json('Journey under way.', z.strictObject({ journey: journeySchema })),
      409: json(
        'The account already has a journey that is not claimed.',
        commonErrors[409].content['application/json'].schema,
      ),
    },
  }),
  list: defineRoute({
    method: 'get',
    path: '/',
    operationId: 'journeys_list',
    summary: 'List the most recent journeys of the account',
    tags,
    security: cookieSecurity,
    request: z.object({}),
    responses: {
      ...commonErrors,
      200: json('Newest first, at most 20.', z.strictObject({ journeys: z.array(journeySchema) })),
    },
  }),
  read: defineRoute({
    method: 'get',
    path: '/:id',
    operationId: 'journeys_read',
    summary: 'Read one journey of the account',
    tags,
    security: cookieSecurity,
    request: z.object({ params: identityParams }),
    responses: {
      ...commonErrors,
      200: json('Journey with its time away.', z.strictObject({ journey: journeySchema })),
    },
  }),
  claim: defineRoute({
    method: 'post',
    path: '/:id/claim',
    operationId: 'journeys_claim',
    summary: 'Claim a journey; only one call resolves it',
    tags,
    security: csrfSecurity,
    request: z.object({ params: identityParams, body: emptyBody }),
    responses: {
      ...commonErrors,
      200: json(
        'The journey as stored. `resolved` is true only for the one call that claimed it; claiming again changes nothing.',
        z.strictObject({ journey: journeySchema, resolved: z.boolean() }),
      ),
    },
  }),
};

/** The same contracts with the paths the API serves them at. */
export const journeysApiContracts = Object.values(journeysContracts).map((contract) => ({
  ...contract,
  path: `${journeysPath}${contract.path}`.replace(/\/$/, ''),
}));

export type JourneyChoice = z.output<typeof journeysContracts.start.request>['body'];
export type JourneyView = z.output<typeof journeySchema>;
