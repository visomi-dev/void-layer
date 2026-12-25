// The picture of the scene: backdrop, figures and health bars on a Pixora canvas.
// It carries no text or controls and stays inert; the DOM view says everything it shows.

import { Texture } from 'pixi.js';
import { computed, createApp, defineScene, GraphicsObject, onInit, signal, SpriteObject, tween } from 'pixora';
import type { Graphics, Scene, Scope, Signal } from 'pixora';

import { characterDraw, characterIds, FIGURE_HEIGHT, placeArt, textureSize } from '../characters';
import type { ArtPlacement, CharacterId, FigureKey } from '../characters';
import { artUrl, loadArtTexture } from '../characters/textures';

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
// A file that has neither loaded nor failed after this long gives way to the mock figure.
const ART_TIMEOUT_MS = 10_000;

function isCharacterId(figureId: string): figureId is CharacterId {
  return (characterIds as readonly string[]).includes(figureId);
}

/** The figure a combatant shows on its side of the stage, with its art when it has one. */
function stageFigure(figureId: string, side: Standing['side']) {
  if (!isCharacterId(figureId)) {
    return undefined;
  }

  const key: FigureKey = { characterId: figureId, projection: 'eye-level', view: side === 'party' ? 'right' : 'left' };

  return { key, placement: placeArt(key, NOMINAL_HEIGHT) };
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
  /** Files whose load has started, so each is requested once. */
  const requested = new Set<string>();
  let pixelsPerUnit = 1;
  let scope: Scope | undefined;

  function addSlot(scene: Scene, side: Standing['side'], index: number, baseX: number) {
    const lunge = signal(0);
    const target = computed(() => standings.value.filter((candidate) => candidate.side === side)[index]);
    // Redraw a figure only when another character takes the slot, not on every hit.
    const figureId = computed(() => target.value?.figureId);
    const figure = computed(() => (figureId.value === undefined ? undefined : stageFigure(figureId.value, side)));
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
        // The bar sits above the figure's art, also while it loads, so it does not jump when the
        // art arrives; it sits above the mock when that is what the slot draws.
        y: computed(() => {
          const placement = figure.value?.placement;
          const drawsArt = placement && textures.value.get(placement.art.file) !== 'failed';

          return GROUND - (drawsArt ? placement.rise : NOMINAL_HEIGHT) - BAR_GAP;
        }),
        draw: (graphics) => {
          if (target.value) {
            drawHealthBar(graphics, target.value);
          }
        },
      },
    });
  }

  /**
   * Starts drawing an art file unless that has started already. Each file settles on its own:
   * a failure, or a file that does not answer in time, leaves the mock figure. A file that
   * still arrives after its time ran out replaces the mock.
   */
  function loadArt(placement: ArtPlacement) {
    const { file } = placement.art;

    if (requested.has(file)) {
      return;
    }

    requested.add(file);

    const settle = (texture: Texture | 'failed') => {
      textures.value = new Map(textures.value).set(file, texture);
    };
    const url = artUrl(file);

    if (!url) {
      settle('failed');

      return;
    }

    const { width, height } = textureSize(placement, pixelsPerUnit);
    const timeout = window.setTimeout(() => settle('failed'), ART_TIMEOUT_MS);

    void loadArtTexture(url, width, height)
      .catch(() => 'failed' as const)
      .then((texture) => {
        window.clearTimeout(timeout);
        settle(texture);
      });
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

  pixelsPerUnit = Math.min(
    MAX_PIXELS_PER_UNIT,
    Math.max(1, (mount.clientWidth / WIDTH) * (window.devicePixelRatio || 1)),
  );

  return {
    show: (next) => {
      standings.value = next;

      // Only the art of the figures on the stage is fetched; they appear as it arrives.
      for (const { figureId, side } of next) {
        const placement = stageFigure(figureId, side)?.placement;

        if (placement) {
          loadArt(placement);
        }
      }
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
