// Placeholder figures drawn with plain shapes until the final SVG art exists.
// They are deliberately crude, but sides and facing are correct so mirroring bugs stay visible.

import { resolveFigure } from './figures';
import type { CharacterId, CharacterView, FigureKey, Projection } from './model';

/** Nominal height, in scene units, of an eye-level figure. The origin is the centre of the feet. */
export const FIGURE_HEIGHT = 48;

// Isometric figures are seen from above: shorter, with a relatively larger head.
const ISOMETRIC_SQUASH = 0.75;
const ISOMETRIC_HEAD_SCALE = 1.2;

/** Nominal height of a figure in the given projection. */
export function figureHeight(projection: Projection): number {
  return projection === 'isometric' ? FIGURE_HEIGHT * ISOMETRIC_SQUASH : FIGURE_HEIGHT;
}

/** The subset of PixiJS `Graphics` the mock uses; a real `Graphics` satisfies it. */
export type MockGraphics = {
  circle: (x: number, y: number, radius: number) => MockGraphics;
  ellipse: (x: number, y: number, radiusX: number, radiusY: number) => MockGraphics;
  poly: (points: number[]) => MockGraphics;
  fill: (style: number | { color: number; alpha: number }) => MockGraphics;
};

type PropShape = 'cape' | 'lantern' | 'blade' | 'bow' | 'braid' | 'pouch' | 'band' | 'crack';

/**
 * A prop is placed in the character's own frame: `side` is +1 at the character's own left and
 * -1 at the own right; `forward` is +1 in front of the chest and -1 on the back. `height` is a
 * fraction of the figure height.
 */
type Prop = {
  readonly shape: PropShape;
  readonly side: number;
  readonly forward: number;
  readonly height: number;
  readonly color: number;
};

type Look = {
  readonly body: number;
  readonly head: number;
  readonly headShape: 'round' | 'eared' | 'bell';
  readonly halfWidth: number;
  readonly headRadius: number;
  readonly eyes: number;
  /** False for figures that float above the ground. */
  readonly feet: boolean;
  readonly props: readonly Prop[];
};

export const LANTERN_COLOR = 0xffd54a;
const SHADOW = { color: 0x000000, alpha: 0.3 };
const LEGS = 0x2b2533;
const DARK = 0x1b1722;

// The side of the elf's braid, pouch and bracer is a mock assumption until the art sheets land.
const looks: Record<CharacterId, Look> = {
  traveller: {
    body: 0xc0392b,
    head: 0xe8b98a,
    headShape: 'round',
    halfWidth: 7,
    headRadius: 7,
    eyes: DARK,
    feet: true,
    props: [
      { shape: 'cape', side: 0, forward: -1, height: 0.72, color: 0x8e2318 },
      { shape: 'lantern', side: 1, forward: 0.3, height: 0.35, color: LANTERN_COLOR },
      { shape: 'blade', side: -1, forward: 0, height: 0.4, color: 0xcfd6dd },
    ],
  },
  elf: {
    body: 0x3f8f5f,
    head: 0xf1d2b0,
    headShape: 'round',
    halfWidth: 6,
    headRadius: 6.5,
    eyes: DARK,
    feet: true,
    props: [
      { shape: 'bow', side: 0, forward: -1, height: 0.5, color: 0x8a5a2b },
      { shape: 'braid', side: 0.6, forward: -0.5, height: 0.8, color: 0xe6c35c },
      { shape: 'pouch', side: -1, forward: 0.2, height: 0.3, color: 0x6b4a2a },
      { shape: 'band', side: 1, forward: 0.2, height: 0.42, color: 0x3a2a1a },
    ],
  },
  goblin: {
    body: 0x7a6a2f,
    head: 0x9fbf3b,
    headShape: 'eared',
    halfWidth: 7,
    headRadius: 7.5,
    eyes: DARK,
    feet: true,
    props: [],
  },
  soul: {
    body: 0xbfe9ff,
    head: 0xe6f7ff,
    headShape: 'round',
    halfWidth: 6,
    headRadius: 7,
    eyes: 0x2a5b7a,
    feet: false,
    props: [],
  },
  'bell-ringer': {
    body: 0x6b3fa0,
    head: 0xb08d57,
    headShape: 'bell',
    halfWidth: 8,
    headRadius: 8,
    eyes: 0xffe9a8,
    feet: true,
    props: [
      { shape: 'cape', side: 0, forward: -1, height: 0.72, color: 0x4a2a73 },
      { shape: 'crack', side: 0.4, forward: 1, height: 0.86, color: DARK },
    ],
  },
};

// Facing as [towards screen right, towards the viewer].
const facing: Record<CharacterView, readonly [number, number]> = {
  front: [0, 1],
  'front-right': [1, 1],
  right: [1, 0],
  'back-right': [1, -1],
  back: [0, -1],
  'back-left': [-1, -1],
  left: [-1, 0],
  'front-left': [-1, 1],
};

/** Draws the mock figure for `key` with its origin at the centre of the feet. */
export function drawMockFigure(graphics: MockGraphics, key: FigureKey): void {
  // A mirrored figure is drawn exactly as the final art will be: the right view, flipped.
  const { view, mirrored } = resolveFigure(key);
  const look = looks[key.characterId];
  const [right, toward] = facing[view];
  const flip = mirrored ? -1 : 1;
  const isometric = key.projection === 'isometric';
  const squash = isometric ? ISOMETRIC_SQUASH : 1;
  const height = FIGURE_HEIGHT;

  // Shapes take heights above the ground; the screen y axis points down.
  const sx = (x: number) => x * flip;
  const sy = (y: number) => -y * squash;
  const disc = (x: number, y: number, radius: number, color: number) =>
    graphics.circle(sx(x), sy(y), radius).fill(color);
  const quad = (x: number, bottom: number, top: number, halfBottom: number, halfTop: number) =>
    graphics.poly([
      sx(x - halfBottom),
      sy(bottom),
      sx(x + halfBottom),
      sy(bottom),
      sx(x + halfTop),
      sy(top),
      sx(x - halfTop),
      sy(top),
    ]);
  const box = (x: number, bottom: number, top: number, half: number, color: number) =>
    quad(x, bottom, top, half, half).fill(color);

  const drawProp = ({ shape, side, forward, height: at, color }: Prop) => {
    const x = (side * toward + forward * right) * look.halfWidth;
    const y = at * height;

    switch (shape) {
      case 'cape':
        quad(x, 0.12 * height, y, look.halfWidth * 1.4, look.halfWidth * 0.9).fill(color);
        break;
      case 'lantern':
        box(x, y, y + 5, 0.5, DARK);
        disc(x, y, 3, color);
        break;
      case 'blade':
        box(x, y - 0.28 * height, y, 1, color);
        box(x, y, y + 1.5, 3, DARK);
        break;
      case 'bow':
        graphics
          .poly([sx(x - 6), sy(y - 14), sx(x - 4), sy(y - 14), sx(x + 6), sy(y + 14), sx(x + 4), sy(y + 14)])
          .fill(color);
        break;
      case 'braid':
        box(x, y - 0.22 * height, y, 1.5, color);
        break;
      case 'pouch':
        disc(x, y, 2.5, color);
        break;
      case 'band':
        box(x, y, y + 3, 2.5, color);
        break;
      case 'crack':
        box(x, y - 5, y + 3, 0.6, color);
        break;
    }
  };

  // Positive depth is nearer to the viewer than the body.
  const depth = (prop: Prop) => prop.forward * toward - prop.side * right;

  graphics.ellipse(0, 0, look.halfWidth + 2, 3).fill(SHADOW);
  look.props.filter((prop) => depth(prop) < 0).forEach(drawProp);

  const bodyHalf = look.halfWidth * (toward === 0 ? 0.7 : 1);
  const shoulders = 0.72 * height;

  if (look.feet) {
    box(-bodyHalf / 2, 0, 0.25 * height, 1.5, LEGS);
    box(bodyHalf / 2, 0, 0.25 * height, 1.5, LEGS);
    box(0, 0.22 * height, shoulders, bodyHalf, look.body);
  } else {
    // A floating figure ends in a wisp that trails behind it and never reaches the ground.
    quad(-right * 3, 0.2 * height, 0.45 * height, 0.5, bodyHalf).fill(look.body);
    box(0, 0.45 * height, shoulders, bodyHalf, look.body);
  }

  const radius = look.headRadius * (isometric ? ISOMETRIC_HEAD_SCALE : 1);
  const headX = right * 1.5;
  const headY = (figureHeight(key.projection) - radius) / squash;

  if (look.headShape === 'eared') {
    for (const ear of [-1, 1]) {
      graphics
        .poly([
          sx(headX + ear * radius * 0.6),
          sy(headY) - 3,
          sx(headX + ear * (radius + 6)),
          sy(headY) - 5,
          sx(headX + ear * radius * 0.6),
          sy(headY) + 2,
        ])
        .fill(look.head);
    }
  }

  if (look.headShape === 'bell') {
    graphics
      .poly([
        sx(headX - radius),
        sy(headY) + radius,
        sx(headX + radius),
        sy(headY) + radius,
        sx(headX + radius * 0.5),
        sy(headY) - radius,
        sx(headX - radius * 0.5),
        sy(headY) - radius,
      ])
      .fill(look.head);
  } else {
    disc(headX, headY, radius, look.head);
  }

  // The face is the facing indicator; back views show none.
  if (toward >= 0) {
    const eyeX = headX + right * radius * 0.45;

    disc(eyeX - toward * radius * 0.35, headY, 1.2, look.eyes);
    disc(eyeX + toward * radius * 0.35, headY, 1.2, look.eyes);

    if (right !== 0) {
      graphics
        .poly([
          sx(headX + right * radius * 0.8),
          sy(headY) - 1,
          sx(headX + right * (radius + 3)),
          sy(headY) + 1.5,
          sx(headX + right * radius * 0.8),
          sy(headY) + 3,
        ])
        .fill(look.head);
    }
  }

  look.props.filter((prop) => depth(prop) >= 0).forEach(drawProp);
}
