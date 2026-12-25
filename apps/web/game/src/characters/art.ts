// The illustrated figures that replace the mock ones: which art exists, and how to place it.
// Pure lookups; `textures.ts` turns the files into textures.

import { characterIds, characterViews, projections } from './model';
import type { CharacterId, CharacterView, FigureKey, Projection } from './model';

export type FigureArt = {
  /** Path of the SVG under `./art`. A mirrored entry names the art of the opposite side. */
  readonly file: string;
  /** True when the file must be flipped horizontally (negative `scale.x`) to show the view. */
  readonly mirrored: boolean;
  /** Size in the measure all views of one character share, so one factor scales them all. */
  readonly width: number;
  readonly height: number;
  /** The point between the feet as a fraction of the file's size. Mirroring does not move it. */
  readonly anchor: readonly [number, number];
};

type CharacterArt = {
  /** Suggested height of the character in the town scene; used here only to size characters against each other. */
  readonly townHeight: number;
  readonly figures: Readonly<Partial<Record<`${Projection}/${CharacterView}`, FigureArt>>>;
};

/**
 * Trimmed from the manifest delivered with the art, with its keys translated. It lists only
 * the views a scene uses, because every listed file is shipped. A character or view missing
 * here keeps its mock figure.
 */
export const artManifest: Readonly<Partial<Record<CharacterId, CharacterArt>>> = {
  traveller: {
    townHeight: 168,
    figures: {
      'eye-level/right': {
        file: 'traveller/eye-level/right.svg',
        mirrored: false,
        width: 400,
        height: 1029.9,
        anchor: [0.5355, 0.9855],
      },
    },
  },
  elf: {
    townHeight: 172,
    figures: {
      'eye-level/right': {
        file: 'elf/eye-level/right.svg',
        mirrored: false,
        width: 273.3,
        height: 1027.4,
        anchor: [0.6012, 0.992],
      },
    },
  },
  goblin: {
    townHeight: 134,
    figures: {
      'eye-level/left': {
        file: 'goblin/eye-level/right.svg',
        mirrored: true,
        width: 332,
        height: 1029,
        anchor: [0.5636, 0.987],
      },
    },
  },
  soul: {
    townHeight: 172,
    figures: {
      'eye-level/left': {
        file: 'soul/eye-level/right.svg',
        mirrored: true,
        width: 303.3,
        height: 1029,
        anchor: [0.3841, 0.9879],
      },
    },
  },
  // Unlike the others, the bell-ringer was drawn facing left; its right views are the mirrored ones.
  'bell-ringer': {
    townHeight: 205,
    figures: {
      'eye-level/left': {
        file: 'bell-ringer/eye-level/left.svg',
        mirrored: false,
        width: 587.8,
        height: 1033,
        anchor: [0.4636, 0.9829],
      },
    },
  },
};

// Every character stands about this tall in the manifest's measure, whatever the view.
const ART_STANDING_HEIGHT = 1030;
// The stature that a scene's nominal figure height refers to.
const REFERENCE_TOWN_HEIGHT = 168;

/** The art for a figure, or `undefined` when the mock figure must stay. */
export function figureArt({ characterId, projection, view }: FigureKey): FigureArt | undefined {
  return artManifest[characterId]?.figures[`${projection}/${view}`];
}

/** Every figure that has art, in the order of the character list. */
export function artFigures(): FigureKey[] {
  return characterIds
    .flatMap((characterId) =>
      projections.flatMap((projection) => characterViews.map((view) => ({ characterId, projection, view }))),
    )
    .filter((key) => figureArt(key) !== undefined);
}

/**
 * Scene units per unit of the art's measure for a character, given the height a figure of
 * reference stature has in the scene. It is the same for all views, so a figure keeps its size
 * when it turns, and smaller or taller characters keep their proportion.
 */
export function artScale(characterId: CharacterId, nominalHeight: number): number {
  const townHeight = artManifest[characterId]?.townHeight ?? REFERENCE_TOWN_HEIGHT;

  return (nominalHeight * townHeight) / (REFERENCE_TOWN_HEIGHT * ART_STANDING_HEIGHT);
}

export type ArtPlacement = {
  readonly art: FigureArt;
  /** Size of the drawn file in scene units. */
  readonly width: number;
  readonly height: number;
  /** How far the figure rises above its feet, in scene units. */
  readonly rise: number;
};

/** Where and how large the art of a figure is drawn, or `undefined` when it has none. */
export function placeArt(key: FigureKey, nominalHeight: number): ArtPlacement | undefined {
  const art = figureArt(key);

  if (!art) {
    return undefined;
  }

  const scale = artScale(key.characterId, nominalHeight);
  const height = art.height * scale;

  return { art, width: art.width * scale, height, rise: height * art.anchor[1] };
}

/** Pixel size of the texture that shows a placed figure sharply at the given density. */
export function textureSize(placement: ArtPlacement, pixelsPerUnit: number): { width: number; height: number } {
  return {
    width: Math.max(1, Math.ceil(placement.width * pixelsPerUnit)),
    height: Math.max(1, Math.ceil(placement.height * pixelsPerUnit)),
  };
}
