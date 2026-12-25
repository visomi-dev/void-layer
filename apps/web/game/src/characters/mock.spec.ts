import { describe, expect, it } from 'vitest';

import { drawMockFigure, figureHeight, FIGURE_HEIGHT, LANTERN_COLOR, type MockGraphics } from './mock';
import { characterIds, characterViews, projections, type FigureKey } from './model';

type Shape = {
  readonly kind: 'circle' | 'ellipse' | 'poly';
  /** Flat x, y pairs: the centre of a circle or ellipse, or the points of a polygon. */
  readonly points: number[];
  readonly radius: number;
  fill?: number | { color: number; alpha: number };
};

function record(key: FigureKey): Shape[] {
  const shapes: Shape[] = [];
  const graphics: MockGraphics = {
    circle(x, y, radius) {
      shapes.push({ kind: 'circle', points: [x, y], radius });

      return graphics;
    },
    ellipse(x, y, radiusX, radiusY) {
      shapes.push({ kind: 'ellipse', points: [x, y], radius: Math.max(radiusX, radiusY) });

      return graphics;
    },
    poly(points) {
      shapes.push({ kind: 'poly', points, radius: 0 });

      return graphics;
    },
    fill(style) {
      shapes.at(-1)!.fill = style;

      return graphics;
    },
  };

  drawMockFigure(graphics, key);

  return shapes;
}

const xs = (shape: Shape) => shape.points.filter((_, index) => index % 2 === 0);
const ys = (shape: Shape) => shape.points.filter((_, index) => index % 2 === 1);
const top = (shapes: Shape[]) => Math.min(...shapes.flatMap((shape) => ys(shape).map((y) => y - shape.radius)));
const circles = (shapes: Shape[]) => shapes.filter((shape) => shape.kind === 'circle');
const lanternX = (view: FigureKey['view']) =>
  record({ characterId: 'traveller', projection: 'eye-level', view }).find((shape) => shape.fill === LANTERN_COLOR)!
    .points[0];

const eyes = (view: FigureKey['view']) =>
  circles(record({ characterId: 'goblin', projection: 'eye-level', view })).length - 1;
// Position of the lantern in the drawing order, from 0 (drawn first, behind) to 1.
const lanternOrder = (view: FigureKey['view']) => {
  const shapes = record({ characterId: 'traveller', projection: 'eye-level', view });

  return shapes.findIndex((shape) => shape.fill === LANTERN_COLOR) / shapes.length;
};
// Turns -0 into 0 so flipped coordinates compare equal.
const normalise = (shapes: Shape[]) =>
  shapes.map((shape) => ({ ...shape, points: shape.points.map((value) => value + 0) }));
const grounded = (characterId: FigureKey['characterId']) =>
  record({ characterId, projection: 'eye-level', view: 'front' }).filter(
    (shape) => shape.kind !== 'ellipse' && Math.max(...ys(shape)) + shape.radius >= 0,
  );

describe('mock figures', () => {
  it('draws every figure with filled shapes inside its nominal height', () => {
    for (const characterId of characterIds) {
      for (const projection of projections) {
        for (const view of characterViews) {
          const shapes = record({ characterId, projection, view });

          expect(shapes.length).toBeGreaterThan(2);
          expect(shapes.every((shape) => shape.fill !== undefined)).toBe(true);
          expect(top(shapes)).toBeGreaterThanOrEqual(-figureHeight(projection) - 0.001);
        }
      }
    }
  });

  it('squashes isometric figures', () => {
    expect(figureHeight('eye-level')).toBe(FIGURE_HEIGHT);
    expect(figureHeight('isometric')).toBeLessThan(FIGURE_HEIGHT);
    expect(top(record({ characterId: 'elf', projection: 'isometric', view: 'front' }))).toBeGreaterThan(
      top(record({ characterId: 'elf', projection: 'eye-level', view: 'front' })),
    );
  });

  it('shows a face only when the figure is not seen from behind', () => {
    expect(eyes('front')).toBe(2);
    expect(eyes('right')).toBe(2);
    expect(eyes('front-left')).toBe(2);
    expect(eyes('back')).toBe(0);
    expect(eyes('back-right')).toBe(0);
    expect(eyes('back-left')).toBe(0);
  });

  it("keeps the traveller's lantern in his own left hand", () => {
    // Facing the viewer his left is screen right; seen from behind it is screen left.
    expect(lanternX('front')).toBeGreaterThan(0);
    expect(lanternX('front-left')).toBeGreaterThan(0);
    expect(lanternX('back')).toBeLessThan(0);
    expect(lanternX('back-right')).toBeLessThan(0);
  });

  it("draws the traveller's far-side prop behind his body in side views", () => {
    expect(lanternOrder('right')).toBeLessThan(0.5);
    expect(lanternOrder('left')).toBeGreaterThan(0.5);
  });

  it('draws a mirrored left view as the flipped right view', () => {
    const flipped = record({ characterId: 'bell-ringer', projection: 'eye-level', view: 'front-right' }).map(
      (shape) => ({ ...shape, points: shape.points.map((value, index) => (index % 2 === 0 ? -value : value)) }),
    );

    expect(normalise(record({ characterId: 'bell-ringer', projection: 'eye-level', view: 'front-left' }))).toEqual(
      normalise(flipped),
    );
  });

  it("centres the bell-ringer's crack so mirroring keeps it in place", () => {
    const cracks = record({ characterId: 'bell-ringer', projection: 'eye-level', view: 'front' }).filter(
      (shape) => shape.kind === 'poly' && Math.abs(Math.max(...xs(shape)) - Math.min(...xs(shape)) - 1.2) < 0.001,
    );

    expect(cracks).toHaveLength(1);
    expect(Math.max(...xs(cracks[0])) + Math.min(...xs(cracks[0]))).toBeCloseTo(0);
  });

  it('lets the soul float: only its shadow touches the ground', () => {
    expect(grounded('soul')).toHaveLength(0);
    expect(grounded('goblin').length).toBeGreaterThan(0);
  });
});
