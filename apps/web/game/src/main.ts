import './screen.css';
// Install PixiJS's CSP-compatible shader binding before creating its renderer.
import 'pixi.js/unsafe-eval';

import { createApp, defineScene, GraphicsObject, onInit, TextObject } from 'pixora';

import { expeditionMessage } from './messages';

const mount = document.querySelector<HTMLElement>('#game')!;
const title = document.title;
const { locale, message } = expeditionMessage(navigator.language);

document.documentElement.lang = locale;
document.querySelector('#announcement p')!.textContent = message;

const expedition = defineScene((scene) => {
  onInit(() => {
    scene.add(GraphicsObject, {
      inputs: {
        x: 160,
        y: 52,
        draw: (graphics) => {
          graphics.circle(0, 0, 27).stroke({ color: 0x5e4c7a, width: 1 });
          graphics.poly([0, -18, 11, 0, 0, 18, -11, 0]).fill(0xcaafff);
        },
      },
    });
    const heading = scene.add(TextObject, {
      inputs: {
        x: 160,
        y: 118,
        text: title,
        style: { fill: 0xf5efff, fontFamily: 'Georgia, serif', fontSize: 48 },
      },
    });
    const description = scene.add(TextObject, {
      inputs: {
        x: 160,
        y: 156,
        text: message,
        style: {
          align: 'center',
          fill: 0xc5b8df,
          fontFamily: 'system-ui, sans-serif',
          fontSize: 17,
          wordWrap: true,
          wordWrapWidth: 270,
        },
      },
    });

    heading.display.anchor.set(0.5);
    description.display.anchor.set(0.5, 0);
  });
});

async function start() {
  const app = await createApp<{ expedition: undefined }>({
    mount,
    viewport: { mode: 'fit', width: 320, height: 223 },
    renderer: { background: 0x141222, antialias: true, preference: 'webgl' },
  });

  try {
    app.pixi.canvas.inert = true;
    app.scenes.register('expedition', expedition);

    await app.scenes.goTo('expedition');

    mount.parentElement!.dataset['rendered'] = '';
  } catch (error) {
    app.destroy();

    throw error;
  }
}

// The HTML announcement also serves browsers without a supported renderer.
void start().catch(() => undefined);
