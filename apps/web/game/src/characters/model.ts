// Shared contract between the character layer and the scenes that place figures.
// Names are stable so a mock figure can later be replaced by the final SVG texture
// without touching any scene.

export const characterIds = ['traveller', 'elf', 'goblin', 'soul', 'bell-ringer'] as const;
export type CharacterId = (typeof characterIds)[number];

/** `eye-level` is used in combat and dialogue; `isometric` in towns and exploration. */
export const projections = ['eye-level', 'isometric'] as const;
export type Projection = (typeof projections)[number];

/** Sides are always the character's own. `right` means the figure faces screen right. */
export const characterViews = [
  'front',
  'front-right',
  'right',
  'back-right',
  'back',
  'back-left',
  'left',
  'front-left',
] as const;
export type CharacterView = (typeof characterViews)[number];

export type FigureKey = {
  readonly characterId: CharacterId;
  readonly projection: Projection;
  readonly view: CharacterView;
};

/** Stable asset name, e.g. `traveller/eye-level/front-right`. */
export type FigureName = `${CharacterId}/${Projection}/${CharacterView}`;
