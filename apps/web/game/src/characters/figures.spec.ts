import { describe, expect, it } from 'vitest';

import { figureName, requiredFigureNames, resolveFigure, viewFromDirection } from './figures';
import { characterIds, characterViews, projections, type CharacterId, type FigureKey } from './model';

const allKeys: FigureKey[] = characterIds.flatMap((characterId) =>
  projections.flatMap((projection) => characterViews.map((view) => ({ characterId, projection, view }))),
);

describe('figure names', () => {
  it('are stable strings', () => {
    expect(figureName({ characterId: 'traveller', projection: 'eye-level', view: 'front-right' })).toBe(
      'traveller/eye-level/front-right',
    );
    expect(figureName({ characterId: 'bell-ringer', projection: 'isometric', view: 'back' })).toBe(
      'bell-ringer/isometric/back',
    );
  });
});

describe('figure resolution', () => {
  it('resolves every character, projection and view', () => {
    expect(allKeys).toHaveLength(5 * 2 * 8);

    for (const key of allKeys) {
      const figure = resolveFigure(key);

      expect(figure.name).toBe(figureName({ ...key, view: figure.view }));
      expect(figure.mirrored).toBe(figure.view !== key.view);
    }
  });

  it.each<CharacterId>(['traveller', 'elf'])('keeps the left art of the %s', (characterId) => {
    for (const view of ['left', 'front-left', 'back-left'] as const) {
      expect(resolveFigure({ characterId, projection: 'isometric', view })).toEqual({
        name: `${characterId}/isometric/${view}`,
        view,
        mirrored: false,
      });
    }
  });

  it.each<CharacterId>(['goblin', 'soul', 'bell-ringer'])('mirrors the right art of the %s', (characterId) => {
    const resolve = (view: FigureKey['view']) => resolveFigure({ characterId, projection: 'eye-level', view });

    expect(resolve('left')).toEqual({ name: `${characterId}/eye-level/right`, view: 'right', mirrored: true });
    expect(resolve('front-left')).toEqual({
      name: `${characterId}/eye-level/front-right`,
      view: 'front-right',
      mirrored: true,
    });
    expect(resolve('back-left')).toEqual({
      name: `${characterId}/eye-level/back-right`,
      view: 'back-right',
      mirrored: true,
    });

    for (const view of ['front', 'front-right', 'right', 'back-right', 'back'] as const) {
      expect(resolve(view)).toEqual({ name: `${characterId}/eye-level/${view}`, view, mirrored: false });
    }
  });
});

describe('required figure names', () => {
  const names = requiredFigureNames();

  it('lists each asset once', () => {
    expect(new Set(names).size).toBe(names.length);
    // Two characters with all 8 views and three with 5, in 2 projections.
    expect(names).toHaveLength(2 * 2 * 8 + 3 * 2 * 5);
  });

  it('excludes mirrored views and covers every resolved figure', () => {
    expect(names).toContain('traveller/eye-level/left');
    expect(names).toContain('elf/isometric/back-left');
    expect(names).not.toContain('goblin/eye-level/left');
    expect(names).not.toContain('soul/isometric/front-left');
    expect(names).not.toContain('bell-ringer/eye-level/back-left');

    for (const key of allKeys) {
      expect(names).toContain(resolveFigure(key).name);
    }
  });
});

describe('view from a screen-space direction', () => {
  it.each([
    [1, 0, 'right'],
    [1, 1, 'front-right'],
    [0, 1, 'front'],
    [-1, 1, 'front-left'],
    [-1, 0, 'left'],
    [-1, -1, 'back-left'],
    [0, -1, 'back'],
    [1, -1, 'back-right'],
  ] as const)('maps (%d, %d) to %s', (dx, dy, view) => {
    expect(viewFromDirection(dx, dy)).toBe(view);
  });

  it.each([
    [2, 1, 'front-right'],
    [-2, 1, 'front-left'],
    [-2, -1, 'back-left'],
    [2, -1, 'back-right'],
  ] as const)('maps the isometric grid axis (%d, %d) to %s', (dx, dy, view) => {
    expect(viewFromDirection(dx, dy)).toBe(view);
  });

  it('snaps to the nearest view regardless of distance', () => {
    expect(viewFromDirection(30, 2)).toBe('right');
    expect(viewFromDirection(-0.1, -5)).toBe('back');
  });

  it('returns nothing when there is no movement', () => {
    expect(viewFromDirection(0, 0)).toBeUndefined();
  });
});
