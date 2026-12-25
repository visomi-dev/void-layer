import { basename } from 'node:path';

import { httpErrorHandler, securityHeaders } from '@visomi-stack/web-backend-shared';
import { Router, static as serveStatic } from 'express';

// Vite emits flat assets with an eight-character content hash.
const hashedAsset = /^\/assets\/[\w-]+-[\w-]{8}\.[a-z0-9]+$/i;

export function gameRouter(directory: string | undefined, managedHeaders: boolean) {
  const router = Router();

  if (managedHeaders) {
    router.use(securityHeaders({ isolated: true }));
  }

  if (directory) {
    const files = serveStatic(directory, {
      redirect: false,
      dotfiles: 'ignore',
      cacheControl: false,
      setHeaders: (response, file) =>
        response.setHeader(
          'cache-control',
          basename(file) === 'index.html' ? 'no-cache' : 'public, max-age=31536000, immutable',
        ),
    });

    router.use((request, response, next) => {
      let path: string;

      try {
        path = decodeURIComponent(request.path);
      } catch {
        return response.status(400).set('cache-control', 'no-store').json({ error: 'request_invalid' });
      }

      if (request.path === '/' || (hashedAsset.test(path) && !path.toLowerCase().endsWith('.map'))) {
        return files(request, response, next);
      }

      return next();
    });
  }

  router.use((_request, response) =>
    response.status(404).set('cache-control', 'no-store').json({ error: 'not_found' }),
  );
  router.use(httpErrorHandler);

  return router;
}
