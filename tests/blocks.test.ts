import { describe, expect, test } from 'bun:test';
import { BLOCKS, Block, DEFAULT_HOTBAR, HOTBAR_SLOTS, OCCLUDER, OPAQUE, PLACEABLE_BLOCKS, SOLID } from '../src/world/blocks';
import { TILE_COUNT, TILE_SIZE, Tex, generateTiles } from '../src/world/textures';

const tiles = generateTiles();
const alphaAt = (layer: number, x: number, y: number): number => tiles[layer][((y * TILE_SIZE + x) << 2) | 3];

describe('block registry', () => {
  test('every block id has a definition and lookup entries', () => {
    const ids = BLOCKS.map((b) => b.id);
    expect(new Set(ids).size).toBe(BLOCKS.length);
    for (const def of BLOCKS) {
      expect(def.name.length).toBeGreaterThan(0);
      for (const layer of def.textures) expect(layer).toBeLessThan(TILE_COUNT);
      expect(SOLID[def.id]).toBe(def.solid ? 1 : 0);
      expect(OPAQUE[def.id]).toBe(def.opaque ? 1 : 0);
      expect(OCCLUDER[def.id]).toBe(def.occluder ? 1 : 0);
    }
  });

  test('water is neither solid nor opaque, and the hotbar is placeable', () => {
    expect(SOLID[Block.Water]).toBe(0);
    expect(OPAQUE[Block.Water]).toBe(0);
    expect(DEFAULT_HOTBAR.length).toBe(HOTBAR_SLOTS);
    for (const id of DEFAULT_HOTBAR) expect(PLACEABLE_BLOCKS).toContain(id);
  });
});

describe('procedural textures', () => {
  test('generates every tile at the right size, deterministically', () => {
    expect(tiles.length).toBe(TILE_COUNT);
    for (const tile of tiles) expect(tile.length).toBe(TILE_SIZE * TILE_SIZE * 4);
    expect(generateTiles()).toEqual(tiles);
  });

  test('solid blocks are fully opaque', () => {
    for (const layer of [Tex.GrassTop, Tex.Dirt, Tex.Stone, Tex.Sand, Tex.LogSide, Tex.Brick, Tex.Snow, Tex.Water]) {
      for (let i = 3; i < tiles[layer].length; i += 4) expect(tiles[layer][i]).toBe(255);
    }
  });

  test('leaves have gaps and glass is mostly clear', () => {
    for (const layer of [Tex.Leaves, Tex.PineLeaves, Tex.MapleLeaves]) {
      let clear = 0;
      for (let i = 3; i < tiles[layer].length; i += 4) if (tiles[layer][i] === 0) clear++;
      expect(clear).toBeGreaterThan(20);
      expect(clear).toBeLessThan(140);
    }
    // Frame is solid, centre is see-through.
    expect(alphaAt(Tex.Glass, 0, 0)).toBe(255);
    expect(alphaAt(Tex.Glass, 8, 8)).toBeLessThan(128);
  });

  test('grass and snowy grass show their soil below a ragged top band', () => {
    // Soil is brown (red above green); grass is green and snow is near white.
    const pixel = (layer: number, x: number, y: number): [number, number, number] => {
      const i = (y * TILE_SIZE + x) << 2;
      return [tiles[layer][i], tiles[layer][i + 1], tiles[layer][i + 2]];
    };
    const isSoil = (layer: number, y: number): boolean => pixel(layer, 3, y)[0] > pixel(layer, 3, y)[1];
    const isGreen = (layer: number, y: number): boolean => pixel(layer, 3, y)[1] > pixel(layer, 3, y)[0];
    const isWhite = (layer: number, y: number): boolean => pixel(layer, 3, y)[0] > 220;
    expect(isSoil(Tex.GrassSide, 15)).toBe(true);
    expect(isGreen(Tex.GrassSide, 0)).toBe(true);
    expect(isSoil(Tex.SnowGrassSide, 15)).toBe(true);
    expect(isWhite(Tex.SnowGrassSide, 0)).toBe(true);
  });
});
