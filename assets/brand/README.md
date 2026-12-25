# Void Layer brand assets

Umbral is the owner-approved application artwork for VIS-466. Keep the paths,
proportions and outlined lettering intact. The lettering renders without fonts.

| Asset                                            | Use                                                                             |
| ------------------------------------------------ | ------------------------------------------------------------------------------- |
| `logotype-small.svg`, `logotype-small-dark.svg`  | Horizontal brand marks displayed below 240 px                                   |
| `isotype-small.svg`, `isotype-small-dark.svg`    | Compact headers, previews and workspace avatars displayed below 48 px           |
| `favicon.svg`, `favicon.ico`                     | Browser tabs on either color scheme. The ICO contains 16, 32 and 48 px entries. |
| `apple-touch-icon-180.png`                       | iOS home screen                                                                 |
| `icon-192.png`, `icon-512.png`                   | Site manifest icons with purpose `any`                                          |
| `icon-maskable-192.png`, `icon-maskable-512.png` | Site manifest icons with purpose `maskable`                                     |
| `og-image-1200x630.png`                          | Site social cards                                                               |

Current brand placements use the small drawings. Use the approved drawings with
the traveller for logotypes at 240 px and above and isotypes at 48 px and above.

Astro and Angular render both color variants so CSS can select the mark using
the same `.dark` class as the surrounding UI. This follows explicit theme choices
and the system preference through the existing theme controls. Before JavaScript
runs, the light artwork matches the default light surface. Responsive headers
use picture sources to switch between the logotype and isotype at the small
breakpoint.

Astro imports asset URLs from this directory and emits hashed files, including the
images referenced by its prerendered web app manifest. Angular copies its visible
marks and browser icons to each localized build's `brand/` directory. The Angular
servers expose the same files at `/brand/` for nested routes. Vite emits the game
icons as hashed `/play/assets/` files. Nx tracks the inputs for these builds and
Railway watches this directory for deployment changes.

## Loading indicators

`void-layer-loader-mono.svg` is the editable CSS animation source.
`void-layer-loader-mono-smil.svg` is the runtime version. The shared
`ui-loader` utility uses it as a `currentColor` mask. With reduced motion it
uses the static `isotype-mono-small.svg` mask. Buttons and standalone
loaders retain their existing accessible labels.

## Email and BIMI

`logotype-stack.svg` is the original Visomi Stack artwork used to produce the
email logo. The general Visomi `logotype.svg` and `wordmark.svg` remain here
as resources from VIS-15.

`public.json` allowlists versioned Visomi email PNG and BIMI derivatives for
the gateway's `/static/brand/` namespace. Keep published files and bytes when
adding new versions. See [email branding and BIMI](../../docs/email-branding.md)
for export, pipeline, rollback and certificate activation requirements. The
BIMI SVG is prepared for issuer review. Issuer activation is a separate step.
