import { routes } from '@visomi-stack/web-backend-shared';
import { Router, json, type Request } from 'express';

import type { AuthRuntime } from '../auth/runtime';
import { requireFull } from '../auth/shared/identity';
import { csrf, rateLimit } from '../auth/shared/security';

import { journeysContracts as contracts } from './contract';
import { Journeys } from './service';

// The account comes only from the session; no request field can name another one.
const account = (request: Request) => requireFull(request.user).id;

export function createJourneysRouter(auth: AuthRuntime): Router {
  const router = Router();
  const journeys = new Journeys(auth.database);

  router.use((_request, response, next) => {
    response.set('cache-control', 'no-store');
    next();
  });
  router.use(
    auth.requireInitialized,
    auth.requireVerifiedSession,
    rateLimit(auth.requestLimits, auth.config),
    csrf(auth.config),
    json({ limit: '32kb' }),
  );
  routes.register(router, [
    {
      contract: contracts.start,
      handler: async (request, response, { body }) => {
        const journey = await journeys.start(account(request), body);

        return response.status(201).json({ journey });
      },
    },
    {
      contract: contracts.list,
      handler: async (request, response) => {
        const list = await journeys.list(account(request));

        return response.json({ journeys: list });
      },
    },
    {
      contract: contracts.read,
      handler: async (request, response, { params }) => {
        const journey = await journeys.read(account(request), params.id);

        return response.json({ journey });
      },
    },
    {
      contract: contracts.claim,
      handler: async (request, response, { params }) => {
        const claim = await journeys.claim(account(request), params.id);

        return response.json(claim);
      },
    },
  ]);

  return router;
}
