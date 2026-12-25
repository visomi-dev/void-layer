import { once } from 'node:events';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { request, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { RequestHandler } from 'express';
import { expect, it, vi } from 'vitest';

import type { ApiModule } from '../api-module';
import { createGatewayApp } from '../app';
import type { SiteModule } from '../site-module';

it('serves a public site and a closed game namespace on the site host', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'gateway-game-'));
  const site: SiteModule = {
    handler: vi.fn((_request, response, _next, locals) => {
      response.json({ appOrigin: locals.appOrigin });
    }),
    clientDirectory: join(directory, 'site'),
  };
  const origins = {
    site: 'https://site.example.test',
    auth: 'https://auth.example.test',
    app: 'https://app.example.test',
    vault: 'https://vault.example.test',
  };
  const api = {
    createApp: vi.fn<ApiModule['createApp']>(() => unavailableApi),
    authConfig: vi.fn(),
    createAuthentication: vi.fn(),
  } satisfies ApiModule;
  const gateway = createGatewayApp({ api, origins, gameDirectory: directory, site });
  const server = gateway.listen(0, '127.0.0.1');

  try {
    await once(server, 'listening');

    await mkdir(join(directory, 'assets'));

    const asset = 'assets/game-aB01d_f-.js';
    const sourceMap = 'assets/game-aB01d_f-.map';

    await Promise.all(
      ['index.html', asset, sourceMap, 'assets/plain.js'].map((file) =>
        writeFile(join(directory, file), 'Game fixture'),
      ),
    );

    const port = (server.address() as AddressInfo).port;

    const host = new URL(origins.site).host;
    const read = async (path: string, method = 'GET', headers: Record<string, string> = {}) => {
      const client = request({ hostname: '127.0.0.1', port, path, method, headers: { host, ...headers } });
      const result = once(client, 'response');

      client.end();

      const received = await result;
      const [incoming] = received as [IncomingMessage];
      const body = await incoming.toArray();

      return new Response(body.length ? Buffer.concat(body) : null, {
        status: incoming.statusCode,
        headers: incoming.headers as Record<string, string>,
      });
    };

    const marketing = await read('/');

    expect(marketing.status).toBe(200);

    await expect(marketing.json()).resolves.toEqual({ appOrigin: origins.app });

    for (const healthHost of [host, 'healthcheck.railway.app']) {
      const health = await read('/healthz', 'GET', { host: healthHost });

      expect(health.status).toBe(200);
    }

    for (const [target, location] of [
      ['/play', '/play/'],
      ['/play?source=site', '/play/?source=site'],
      [`http://${host}/play?x=1`, '/play/?x=1'],
    ]) {
      const redirect = await read(target);

      expect(redirect.status).toBe(308);
      expect(redirect.headers.get('location')).toBe(location);
    }

    const page = await read('/play/');

    expect(page.status).toBe(200);
    expect(page.headers.get('cache-control')).toBe('no-cache');
    expect(page.headers.get('content-security-policy')).toContain("script-src 'self'");
    expect(page.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(page.headers.get('content-security-policy')).not.toContain('unsafe-eval');

    await expect(page.text()).resolves.toBe('Game fixture');

    const script = await read(`/play/${asset}`, 'HEAD');

    expect(script.status).toBe(200);
    expect(script.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');

    for (const path of [
      '/play/nope',
      '/play/index.html',
      '/play/assets/plain.js',
      `/play/${sourceMap}`,
      '/play/assets/nope-aB01d_f-.js',
    ]) {
      const missing = await read(path);

      expect(missing.status).toBe(404);
      expect(missing.headers.get('cache-control')).toBe('no-store');
    }

    const invalidRequests: [number, string, string?, Record<string, string>?][] = [
      [400, '/play/%C0'],
      [404, '/play/', 'POST'],
      [403, '/play/', 'GET', { origin: 'https://foreign.example.test' }],
      [404, '/play/', 'GET', { 'x-forwarded-host': new URL(origins.auth).host }],
      [404, '/api/auth/providers'],
    ];

    for (const [status, path, method, headers] of invalidRequests) {
      const response = await read(path, method, headers);

      expect(response.status).toBe(status);
    }

    for (const origin of [origins.auth, origins.app, origins.vault]) {
      const headers = { host: new URL(origin).host };

      for (const path of ['/play', '/play/', `/play/${asset}`]) {
        const response = await read(path, 'GET', headers);

        expect(response.status).toBe(404);
      }
    }

    const legacy = await read('/app/en/home');

    expect(legacy.status).toBe(301);
    expect(site.handler).toHaveBeenCalledOnce();
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));

    await rm(directory, { recursive: true, force: true });
  }
});

const unavailableApi: RequestHandler = (_request, response) => response.sendStatus(404);
