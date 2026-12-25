import type { Graphics } from 'pixora';

import { drawMockFigure } from './mock';
import type { FigureKey } from './model';

/**
 * Returns the `draw` input of a Pixora `GraphicsObject` for a figure, with the origin at the
 * centre of the feet:
 *
 *   scene.add(GraphicsObject, { inputs: { x, y, draw: characterDraw(key) } });
 *
 * Swapping the mock for the final art changes only this function: load the SVG named by
 * `resolveFigure(key).name` as a texture, then draw it with `graphics.texture(...)`, flipped
 * horizontally when `mirrored` is true. Scenes keep calling `characterDraw` unchanged.
 */
export function characterDraw(key: FigureKey): (graphics: Graphics) => void {
  return (graphics) => drawMockFigure(graphics, key);
}
