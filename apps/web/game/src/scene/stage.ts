// The picture of the scene: backdrop, figures and health bars on a Pixora canvas.
// It carries no text or controls and stays inert; the DOM view says everything it shows.

import { Texture } from 'pixi.js';
import { computed, createApp, defineScene, GraphicsObject, onInit, signal, SpriteObject, tween } from 'pixora';
import type { Graphics, Scene, Scope, Signal } from 'pixora';

import {
  artFigures,
  artUrl,
  characterDraw,
  characterIds,
  FIGURE_HEIGHT,
  loadArtTexture,
  placeArt,
  textureSize,
} from '../characters';
import type { CharacterId, FigureKey } from '../characters';

import { stageSlots } from './layout';
import type { Standing } from './state';

export type Stage = {
  /** Shows these combatants: the party on the left facing right, the enemies facing them. */
  show: (standings: readonly Standing[]) => void;
  /** Plays a short lunge of the combatant towards its opponents. */
  strike: (combatantId: string) => void;
};

const WIDTH = 320;
const HEIGHT = 200;
const GROUND = 172;
const FIGURE_SCALE = 1.5;
/** Height on the stage of the mock figure, and of an illustrated figure of reference stature. */
const NOMINAL_HEIGHT = FIGURE_HEIGHT * FIGURE_SCALE;
const BAR_WIDTH = 36;
const BAR_GAP = 12;
// Textures are drawn for the density of the screen, up to this many pixels per scene unit:
// enough for a phone, and it keeps the tallest figure under 400 pixels.
const MAX_PIXELS_PER_UNIT = 4;
const LUNGE = 12;

function isCharacterId(figureId: string): figureId is CharacterId {
  return (characterIds as readonly string[]).includes(figureId);
}

function drawBackdrop(graphics: Graphics) {
  // The monolith tower hangs above the ground and touches nothing.
  graphics.rect(0, 0, WIDTH, HEIGHT).fill(0x141222);
  graphics.circle(236, 60, 70).fill({ color: 0x5e4c7a, alpha: 0.16 });
  graphics.poly([138, -4, 182, -4, 176, 128, 160, 142, 144, 128]).fill(0x0b0a14);
  graphics.poly([138, -4, 182, -4, 176, 128, 160, 142, 144, 128]).stroke({ color: 0x5e4c7a, width: 1 });

  for (let floor = 0; floor < 10; floor += 1) {
    graphics.rect(152, 6 + floor * 12, 16, 1).fill({ color: 0xcaafff, alpha: 0.35 });
  }

  graphics.rect(0, GROUND - 6, WIDTH, HEIGHT - GROUND + 6).fill(0x221d38);
  graphics.rect(0, GROUND - 6, WIDTH, 1).fill(0x5e4c7a);
}

function drawHealthBar(graphics: Graphics, target: Standing) {
  const filled = Math.round((BAR_WIDTH * target.health) / target.maxHealth);

  graphics.rect(-BAR_WIDTH / 2 - 1, -1, BAR_WIDTH + 2, 6).fill(0x0b0a14);
  graphics.rect(-BAR_WIDTH / 2, 0, filled, 4).fill(target.side === 'party' ? 0x8fd6a4 : 0xe07a6a);
}

export async function createStage(mount: HTMLElement): Promise<Stage> {
  const standings = signal<readonly Standing[]>([]);
  const lunges = new Map<string, Signal<number>>();
  // Art file to its texture, or to 'failed' when it could not be drawn; absent while it loads.
  const textures = signal<ReadonlyMap<string, Texture | 'failed'>>(new Map());
  let scope: Scope | undefined;

  function addSlot(scene: Scene, side: Standing['side'], index: number, baseX: number) {
    const lunge = signal(0);
    const target = computed(() => standings.value.filter((candidate) => candidate.side === side)[index]);
    // Redraw a figure only when another character takes the slot, not on every hit.
    const figureId = computed(() => target.value?.figureId);
    const figure = computed(() => {
      const characterId = figureId.value;

      if (characterId === undefined || !isCharacterId(characterId)) {
        return undefined;
      }

      const key: FigureKey = { characterId, projection: 'eye-level', view: side === 'party' ? 'right' : 'left' };

      return { key, placement: placeArt(key, NOMINAL_HEIGHT) };
    });
    const sprite = computed(() => {
      const placement = figure.value?.placement;
      const texture = placement && textures.value.get(placement.art.file);

      return placement && texture && texture !== 'failed' ? { placement, texture } : undefined;
    });
    const x = computed(() => baseX + lunge.value);
    const alpha = computed(() => (target.value && target.value.health > 0 ? 1 : 0.25));

    lunges.set(`${side}-${index}`, lunge);
    scene.add(GraphicsObject, {
      inputs: {
        x,
        y: GROUND,
        scale: FIGURE_SCALE,
        alpha,
        draw: (graphics) => {
          const current = figure.value;

          // The mock stands in only for a figure without art, or whose art failed to load;
          // nothing is drawn while the art is still loading.
          if (!current || (current.placement && textures.value.get(current.placement.art.file) !== 'failed')) {
            return;
          }

          characterDraw(current.key)(graphics);
        },
      },
    });
    scene.add(SpriteObject, {
      inputs: {
        x,
        y: GROUND,
        alpha,
        visible: computed(() => sprite.value !== undefined),
        texture: computed(() => sprite.value?.texture ?? Texture.EMPTY),
        anchor: computed(() => {
          const [anchorX, anchorY] = sprite.value?.placement.art.anchor ?? [0, 0];

          return { x: anchorX, y: anchorY };
        }),
        scale: computed(() => {
          const shown = sprite.value;

          if (!shown) {
            return 1;
          }

          const scaleX = shown.placement.width / shown.texture.width;

          return {
            x: shown.placement.art.mirrored ? -scaleX : scaleX,
            y: shown.placement.height / shown.texture.height,
          };
        }),
      },
    });
    scene.add(GraphicsObject, {
      inputs: {
        x,
        // The bar sits above the figure's art whether or not it has loaded, so it never jumps.
        y: computed(() => GROUND - (figure.value?.placement?.rise ?? NOMINAL_HEIGHT) - BAR_GAP),
        draw: (graphics) => {
          if (target.value) {
            drawHealthBar(graphics, target.value);
          }
        },
      },
    });
  }

  /** Draws each art file once, one after another and the party's first. A failure leaves the mock figure. */
  async function loadArt(pixelsPerUnit: number) {
    for (const key of artFigures()) {
      const placement = key.projection === 'eye-level' ? placeArt(key, NOMINAL_HEIGHT) : undefined;

      if (!placement || textures.value.has(placement.art.file)) {
        continue;
      }

      const { file } = placement.art;
      const url = artUrl(file);
      const { width, height } = textureSize(placement, pixelsPerUnit);
      const loading = url ? loadArtTexture(url, width, height).catch(() => 'failed' as const) : 'failed';
      const texture = await loading;

      textures.value = new Map(textures.value).set(file, texture);
    }
  }

  const stageScene = defineScene((scene) => {
    scope = scene.scope;

    onInit(() => {
      scene.add(GraphicsObject, { inputs: { draw: drawBackdrop } });
      stageSlots.party.forEach((baseX, index) => addSlot(scene, 'party', index, baseX));
      stageSlots.enemy.forEach((baseX, index) => addSlot(scene, 'enemy', index, baseX));
    });
  });

  const app = await createApp<{ stage: undefined }>({
    mount,
    viewport: { mode: 'fit', width: WIDTH, height: HEIGHT },
    renderer: { background: 0x141222, antialias: true, preference: 'webgl' },
  });

  try {
    app.pixi.canvas.inert = true;
    app.scenes.register('stage', stageScene);

    await app.scenes.goTo('stage');
  } catch (error) {
    app.destroy();

    throw error;
  }

  const pixelsPerUnit = (mount.clientWidth / WIDTH) * (window.devicePixelRatio || 1);

  // The stage is usable at once; the figures appear as their art arrives.
  void loadArt(Math.min(MAX_PIXELS_PER_UNIT, Math.max(1, pixelsPerUnit)));

  return {
    show: (next) => {
      standings.value = next;
    },
    strike: (combatantId) => {
      const actor = standings.value.find(({ id }) => id === combatantId);
      const index = standings.value
        .filter(({ side }) => side === actor?.side)
        .findIndex(({ id }) => id === combatantId);
      const lunge = lunges.get(`${actor?.side}-${index}`);

      if (!actor || !lunge) {
        return;
      }

      const reach = actor.side === 'party' ? LUNGE : -LUNGE;

      tween(
        lunge,
        [
          { to: reach, durationMs: 90, easing: 'ease-out' },
          { to: 0, durationMs: 140 },
        ],
        scope,
      );
    },
  };
}
