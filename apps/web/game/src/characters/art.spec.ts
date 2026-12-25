import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import { describe, expect, it } from 'vitest';

import { firstScene, startingParty } from '../content/first-scene';

import { artFigures, artManifest, artScale, figureArt, placeArt, textureSize } from './art';
import { characterIds, type CharacterId, type FigureKey } from './model';

const artDirectory = join(import.meta.dirname, 'art');
const committedFiles = readdirSync(artDirectory, { recursive: true, encoding: 'utf8' })
  .map((file) => file.replaceAll('\\', '/'))
  .filter((file) => file.endsWith('.svg'))
  .sort();
const listedArt = Object.values(artManifest).flatMap((character) => Object.values(character.figures));

/** The stage shows the party facing right and the enemies facing left, at eye level. */
function stageKey(figureId: string, side: 'party' | 'enemy'): FigureKey {
  return { characterId: figureId as CharacterId, projection: 'eye-level', view: side === 'party' ? 'right' : 'left' };
}

describe('figure art lookup', () => {
  it('finds the art of a view with its anchor and size', () => {
    expect(figureArt({ characterId: 'traveller', projection: 'eye-level', view: 'right' })).toEqual({
      file: 'traveller/eye-level/right.svg',
      mirrored: false,
      width: 400,
      height: 1029.9,
      anchor: [0.5355, 0.9855],
    });
  });

  it.each<CharacterId>(['goblin', 'soul'])('mirrors the right art for the left view of the %s', (characterId) => {
    const art = figureArt({ characterId, projection: 'eye-level', view: 'left' });

    expect(art?.file).toBe(`${characterId}/eye-level/right.svg`);
    expect(art?.mirrored).toBe(true);
  });

  it('uses the own left art of the bell-ringer', () => {
    const art = figureArt({ characterId: 'bell-ringer', projection: 'eye-level', view: 'left' });

    expect(art?.file).toBe('bell-ringer/eye-level/left.svg');
    expect(art?.mirrored).toBe(false);
  });

  it('has no art for a view or projection that was not shipped', () => {
    expect(figureArt({ characterId: 'traveller', projection: 'eye-level', view: 'back' })).toBeUndefined();
    expect(figureArt({ characterId: 'traveller', projection: 'isometric', view: 'right' })).toBeUndefined();
    expect(placeArt({ characterId: 'bell-ringer', projection: 'eye-level', view: 'right' }, 72)).toBeUndefined();
  });

  it('lists the figures with art in the order of the character list', () => {
    expect(artFigures()).toEqual([
      { characterId: 'traveller', projection: 'eye-level', view: 'right' },
      { characterId: 'elf', projection: 'eye-level', view: 'right' },
      { characterId: 'goblin', projection: 'eye-level', view: 'left' },
      { characterId: 'soul', projection: 'eye-level', view: 'left' },
      { characterId: 'bell-ringer', projection: 'eye-level', view: 'left' },
    ]);
  });

  it('keeps anchors inside the file and names each view after its own side unless mirrored', () => {
    for (const [name, art] of Object.values(artManifest).flatMap((character) => Object.entries(character.figures))) {
      const [anchorX, anchorY] = art.anchor;

      expect(anchorX).toBeGreaterThan(0);
      expect(anchorX).toBeLessThan(1);
      expect(anchorY).toBeGreaterThan(0.9);
      expect(anchorY).toBeLessThanOrEqual(1);
      expect(art.file.endsWith(`/${name}.svg`)).toBe(!art.mirrored);
    }
  });
});

describe('figure art placement', () => {
  it('scales a character by one factor, whatever the view', () => {
    const scale = artScale('traveller', 72);
    const placed = placeArt({ characterId: 'traveller', projection: 'eye-level', view: 'right' }, 72);

    expect(placed?.width).toBeCloseTo(400 * scale);
    expect(placed?.height).toBeCloseTo(1029.9 * scale);
    expect(placed?.rise).toBeCloseTo(1029.9 * scale * 0.9855);
  });

  it('draws a figure of reference stature at the nominal height', () => {
    expect(placeArt({ characterId: 'traveller', projection: 'eye-level', view: 'right' }, 72)?.height).toBeCloseTo(
      72,
      0,
    );
  });

  it('keeps the proportion between characters', () => {
    expect(artScale('goblin', 72) / artScale('traveller', 72)).toBeCloseTo(134 / 168);
    expect(artScale('bell-ringer', 72) / artScale('traveller', 72)).toBeCloseTo(205 / 168);
  });

  it('sizes the texture for the pixel density, in whole pixels', () => {
    const placed = placeArt({ characterId: 'bell-ringer', projection: 'eye-level', view: 'left' }, 72)!;

    expect(textureSize(placed, 4)).toEqual({
      width: Math.ceil(placed.width * 4),
      height: Math.ceil(placed.height * 4),
    });
    expect(textureSize(placed, 4).height).toBeLessThan(400);
    expect(textureSize(placed, 0)).toEqual({ width: 1, height: 1 });
  });
});

describe('figures of the first scene', () => {
  const party = startingParty.map(({ figureId }) => stageKey(figureId, 'party'));
  const enemies = firstScene.encounters.flatMap((encounter) =>
    encounter.enemies.map(({ figureId }) => stageKey(figureId, 'enemy')),
  );

  it('map each combatant to the art of its own character', () => {
    for (const key of [...party, ...enemies]) {
      expect(characterIds).toContain(key.characterId);
      expect(figureArt(key)?.file.startsWith(`${key.characterId}/`)).toBe(true);
    }
  });

  it('ship no art that the stage does not show', () => {
    const shown = new Set([...party, ...enemies].map((key) => figureArt(key)?.file));

    expect([...shown].sort()).toEqual(committedFiles);
  });
});

describe('committed art files', () => {
  it('are exactly the files the manifest lists', () => {
    expect([...new Set(listedArt.map((art) => art.file))].sort()).toEqual(committedFiles);
  });

  // The files are drawn as images, where scripts never run, but they are also served as
  // documents of this origin: nothing in them may execute or reach outside the file.
  it.each(committedFiles)('%s holds only inert drawing', (file) => {
    const svg = readFileSync(join(artDirectory, file), 'utf8');
    const elements = new Set([...svg.matchAll(/<\s*([A-Za-z][\w:-]*)/g)].map((match) => match[1]));
    const attributes = new Set([...svg.matchAll(/\s([A-Za-z_:][\w:.-]*)\s*=/g)].map((match) => match[1]));

    expect([...elements].sort()).toEqual(['g', 'path', 'svg']);
    expect([...attributes].sort()).toEqual(['d', 'fill', 'height', 'id', 'transform', 'viewBox', 'width', 'xmlns']);
    expect(svg).not.toMatch(/<[!?]/);
    expect(svg).not.toMatch(/url\(|data:|javascript:|@import/i);
    expect(svg.match(/https?:\/\/[^"]*/g)).toEqual(['http://www.w3.org/2000/svg']);
    expect(relative(artDirectory, join(artDirectory, file))).toBe(file);
  });
});
