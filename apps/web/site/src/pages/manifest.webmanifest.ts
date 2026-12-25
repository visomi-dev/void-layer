/* eslint-disable @nx/enforce-module-boundaries -- Vite emits these shared image assets as browser URLs. */
import icon192 from '../../../../../assets/brand/icon-192.png?url';
import icon512 from '../../../../../assets/brand/icon-512.png?url';
import maskable192 from '../../../../../assets/brand/icon-maskable-192.png?url';
import maskable512 from '../../../../../assets/brand/icon-maskable-512.png?url';
/* eslint-enable @nx/enforce-module-boundaries */

export const prerender = true;

export function GET() {
  return Response.json(
    {
      name: 'Void Layer',
      icons: [
        { src: icon192, sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: icon512, sizes: '512x512', type: 'image/png', purpose: 'any' },
        { src: maskable192, sizes: '192x192', type: 'image/png', purpose: 'maskable' },
        { src: maskable512, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    },
    { headers: { 'Content-Type': 'application/manifest+json' } },
  );
}
