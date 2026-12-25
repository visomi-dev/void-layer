// The picture of the scene: backdrop, figures and health bars on a Pixora canvas.
// It carries no text or controls and stays inert; the DOM view says everything it shows.

import { computed, createApp, defineScene, GraphicsObject, onInit, signal, tween } from 'pixora';
import type { Graphics, Scene, Scope, Signal } from 'pixora';

import { characterDraw, characterIds, FIGURE_HEIGHT } from '../characters';
import type { CharacterId } from '../characters';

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
const BAR_WIDTH = 36;
const BAR_Y = GROUND - FIGURE_HEIGHT * FIGURE_SCALE - 12;
const LUNGE = 12;
/** Horizontal feet positions per side, front of the line first. */
const slots = { party: [100, 48], enemy: [220, 272] } as const;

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
  let scope: Scope | undefined;

  function addSlot(scene: Scene, side: Standing['side'], index: number, baseX: number) {
    const lunge = signal(0);
    const target = computed(() => standings.value.filter((candidate) => candidate.side === side)[index]);
    // Redraw a figure only when another character takes the slot, not on every hit.
    const figureId = computed(() => target.value?.figureId);
    const x = computed(() => baseX + lunge.value);

    lunges.set(`${side}-${index}`, lunge);
    scene.add(GraphicsObject, {
      inputs: {
        x,
        y: GROUND,
        scale: FIGURE_SCALE,
        alpha: computed(() => (target.value && target.value.health > 0 ? 1 : 0.25)),
        draw: (graphics) => {
          const characterId = figureId.value;

          if (characterId === undefined || !isCharacterId(characterId)) {
            return;
          }

          characterDraw({ characterId, projection: 'eye-level', view: side === 'party' ? 'right' : 'left' })(graphics);
        },
      },
    });
    scene.add(GraphicsObject, {
      inputs: {
        x,
        y: BAR_Y,
        draw: (graphics) => {
          if (target.value) {
            drawHealthBar(graphics, target.value);
          }
        },
      },
    });
  }

  const stageScene = defineScene((scene) => {
    scope = scene.scope;

    onInit(() => {
      scene.add(GraphicsObject, { inputs: { draw: drawBackdrop } });
      slots.party.forEach((baseX, index) => addSlot(scene, 'party', index, baseX));
      slots.enemy.forEach((baseX, index) => addSlot(scene, 'enemy', index, baseX));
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
