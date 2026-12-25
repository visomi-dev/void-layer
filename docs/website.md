# Public website

The Astro website introduces Void Layer, a browser game served at `/play/` on the
same host. Its landing page states the premise, links to the game and to the
public repository, and reports that the project is an early prototype.

## Pages and ownership

Every public page has English and Spanish routes:

| Route after `/en/` or `/es/` | Purpose                                                          |
| ---------------------------- | ---------------------------------------------------------------- |
| `/`                          | Landing page: premise, link to `/play/`, how an expedition works |
| `privacy/`                   | Analytics and telemetry notice with the consent setting          |
| `foundations/`               | Typography, color and surface samples (not linked, `noindex`)    |
| `ui/`                        | Component catalog and framework usage (not linked, `noindex`)    |
| `ui/shell/`                  | Standalone application-shell example (not linked, `noindex`)     |
| `button/`                    | Shared button demo used by browser tests (not linked, `noindex`) |

The sitemap lists only the landing and privacy pages. The catalog routes remain
because the browser suite verifies the shared UI through them.

The Visomi Stack template's setup guide, architecture page and blog are kept as
`src/pages/[locale]/_docs.astro`, `_architecture.astro` and `_blog/`. Astro does
not route files or directories whose name starts with an underscore, so these
addresses return 404. Removing the underscore restores a route; its copy, links
and sitemap entry need review first. The template's introduction in
`content/blog/` is a draft.

`src/layouts/site.astro` owns public navigation, skip navigation, one main
landmark and the footer. It composes the import-safe base document. Marketing
parts live in `src/components/site/`; existing native UI adapters and shared
recipes are reused. Text/navigation links use the shared `Link` adapter with
explicit color and underline variants; their layout stays at the call site. The standalone application-shell and button experiments keep
their focused demo layouts.

Public content lives in `src/content/en.ts` and `es.ts`. The launch copy is
provisional: header, footer and landing text precede the `architecture` key in
both files. `site.ts` owns the repository URL, the `/play/` path and the typed
page identifiers, so changing language retains the current public page. The
sticky header offers the game link from 360px; narrower screens rely on the
landing page's own call to action. No client router or extra UI runtime is
required.

Both website and application headers show the current language as selected text
with `aria-current="true"` and the alternate language as a native link. Full
native names (`English`, `Español`) follow the
[GOV.UK language navigation pattern](https://design-system.service.gov.uk/components/language-navigation/).
Ordinary pages preserve their query and fragment when switching language;
authentication screens retain their existing safe restart rules.

## Visual and content direction

The design retains zinc/blue, local Inter/Manrope/JetBrains Mono fonts and the
shared focus treatment. The landing page uses the existing heading, text, link
and button adapters. Its first heading contains the Void Layer logotype, whose
alternative text names the product, followed by the headline. Copy is limited to
the agreed premise: no dates, prices, testimonials, statistics or sign-up forms.

Sections cap vertical padding at 64px per side, with smaller spacing on mobile.
Page content determines height; spacing separates groups without forcing them
to fill a viewport.

The landing and privacy pages load only the TypeScript
theme-control script compiled by Astro. The component catalog additionally retains its small
native demo script. Scripts remain external for Express CSP compatibility.
Both theme-switcher adapters share CSS keyframes: the incoming icon enters from
below and the outgoing icon leaves above in either direction. Initial theme
restoration does not animate, and reduced-motion preferences disable the cycle.
Metadata contains localized descriptions and Open Graph text. The landing page
adds its canonical address, `hreflang` alternates for both languages and
`og:url`, resolved against the `site` origin in `astro.config.mjs`. The social
preview image comes from `assets/brand/`.

## Development and checks

```sh
pnpm nx serve web-site
pnpm nx run-many -t build lint typecheck e2e -p web-site
```

Find the website dev port with `pnpm --silent ports site`. Production browser checks use
the compiled Astro middleware through Express.

Browser coverage checks SSR HTML, locale navigation, the no-JavaScript game
link, working internal destinations, the sitemap, that the template pages are
not served or linked, theme persistence, native samples, text contrast in both
themes, reduced motion and layouts from 320px to 1440px. Screenshots use
synthetic content and stay in local Playwright output. These checks are not a
complete screen-reader or WCAG certification.

Framework references: [Astro layouts](https://docs.astro.build/en/basics/layouts/)
and [localized routing](https://docs.astro.build/en/guides/internationalization/).

Shared visual primitives also cover public typography, content containers,
card surfaces, terminal code, native theme selects, labels, avatars, badges and
informational alerts. The same typed options are exposed by the Angular and
Astro adapters. Site compositions own page spacing, responsive grids, branding
and illustration details. Native mobile details/summary and linked cards apply
shared recipes directly to their semantic hosts. See the UI library README for
options and composition examples. This introduces no client-side UI runtime.
