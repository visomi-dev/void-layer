// Pure naming and view rules for character figures. No rendering code lives here.

import {
  characterIds,
  characterViews,
  projections,
  type CharacterId,
  type CharacterView,
  type FigureKey,
  type FigureName,
} from './model';

export type ResolvedFigure = {
  /** Name of the art that is actually drawn; a right view when `mirrored` is true. */
  readonly name: FigureName;
  /** View of that art, before any mirroring. */
  readonly view: CharacterView;
  /** True when the art must be flipped horizontally to show the requested view. */
  readonly mirrored: boolean;
};

// Mirroring would move the traveller's lantern and sword, and the elf's braid, pouch and
// bracer, to the wrong side, so these two have their own left-side art.
const charactersWithLeftArt: ReadonlySet<CharacterId> = new Set(['traveller', 'elf']);

const mirrorSources: Partial<Record<CharacterView, CharacterView>> = {
  left: 'right',
  'front-left': 'front-right',
  'back-left': 'back-right',
};

// Screen directions in 45 degree steps, clockwise from screen right (screen y grows downwards).
const viewsClockwiseFromRight: readonly CharacterView[] = [
  'right',
  'front-right',
  'front',
  'front-left',
  'left',
  'back-left',
  'back',
  'back-right',
];

export function figureName({ characterId, projection, view }: FigureKey): FigureName {
  return `${characterId}/${projection}/${view}`;
}

export function resolveFigure(key: FigureKey): ResolvedFigure {
  const source = charactersWithLeftArt.has(key.characterId) ? undefined : mirrorSources[key.view];
  const view = source ?? key.view;

  return { name: figureName({ ...key, view }), view, mirrored: source !== undefined };
}

/** Every distinct asset the final art must provide: the hand-off checklist. Mirrored views are excluded. */
export function requiredFigureNames(): FigureName[] {
  return characterIds
    .flatMap((characterId) =>
      projections.flatMap((projection) =>
        characterViews.map((view) => resolveFigure({ characterId, projection, view })),
      ),
    )
    .filter((figure) => !figure.mirrored)
    .map((figure) => figure.name);
}

/**
 * Maps a movement in screen space (pixels, x to the right, y downwards) to the view of a figure
 * walking that way, snapped to the nearest of the 8 views. Moving down the screen is moving
 * towards the viewer, so it shows the front.
 *
 * On a 2:1 isometric grid a step along a grid axis is a screen diagonal such as (2, 1) and gives
 * a diagonal view (`front-right`); a step across two axes gives `front`, `back`, `left` or `right`.
 *
 * Returns `undefined` for no movement, so the caller keeps the current view.
 */
export function viewFromDirection(dx: number, dy: number): CharacterView | undefined {
  if (dx === 0 && dy === 0) {
    return undefined;
  }

  const step = Math.round(Math.atan2(dy, dx) / (Math.PI / 4));

  return viewsClockwiseFromRight[(step + 8) % 8];
}
