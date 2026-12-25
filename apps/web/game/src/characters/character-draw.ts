import type { Graphics } from 'pixora';

import { drawMockFigure } from './mock';
import type { FigureKey } from './model';

/**
 * Returns the `draw` input of a Pixora `GraphicsObject` for a figure, with the origin at the
 * centre of the feet:
 *
 *   scene.add(GraphicsObject, { inputs: { x, y, draw: characterDraw(key) } });
 *
 * This draws the mock figure. A figure that has art (see `./art`) is shown as a sprite of its
 * texture instead, and the mock stays as the stand-in when there is no art or it fails to load.
 */
export function characterDraw(key: FigureKey): (graphics: Graphics) => void {
  return (graphics) => drawMockFigure(graphics, key);
}
