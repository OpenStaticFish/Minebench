/**
 * Block registry.
 *
 * Besides the human-readable definitions this module fills flat lookup tables
 * indexed by block id. The mesher and the physics read those tables in their
 * inner loops, where object property lookups would be wasteful.
 */
import { Tex } from './textures';

export const Block = {
  Air: 0,
  Grass: 1,
  Dirt: 2,
  Stone: 3,
  Sand: 4,
  Gravel: 5,
  Log: 6,
  Leaves: 7,
  Planks: 8,
  Brick: 9,
  Glass: 10,
  Water: 11,
  SnowGrass: 12,
  PineLog: 13,
  PineLeaves: 14,
  Sandstone: 15,
  Ice: 16,
  Cactus: 17,
  StoneBricks: 18,
  Slate: 19,
  MapleLeaves: 20,
  Snow: 21,
} as const;

export type BlockId = (typeof Block)[keyof typeof Block];

/** How a block is turned into geometry. */
export const KIND_AIR = 0;
export const KIND_CUBE = 1;
/** Full cube with transparent texels (leaves, glass): drawn with alpha test. */
export const KIND_CUTOUT = 2;
export const KIND_WATER = 3;

export interface BlockDef {
  readonly id: BlockId;
  readonly name: string;
  readonly kind: number;
  /** Collides with the player. */
  readonly solid: boolean;
  /** Completely hides the faces of neighbouring blocks. */
  readonly opaque: boolean;
  /** Darkens neighbouring corners (ambient occlusion) and blocks skylight. */
  readonly occluder: boolean;
  readonly breakable: boolean;
  readonly placeable: boolean;
  /** Texture layers for [top, bottom, side]. */
  readonly textures: readonly [top: number, bottom: number, side: number];
}

const cube = (
  id: BlockId,
  name: string,
  top: number,
  bottom: number,
  side: number,
  options: { breakable?: boolean; placeable?: boolean } = {},
): BlockDef => ({
  id,
  name,
  kind: KIND_CUBE,
  solid: true,
  opaque: true,
  occluder: true,
  breakable: options.breakable ?? true,
  placeable: options.placeable ?? true,
  textures: [top, bottom, side],
});

const cutout = (id: BlockId, name: string, texture: number): BlockDef => ({
  id,
  name,
  kind: KIND_CUTOUT,
  solid: true,
  opaque: false,
  // Leaves shade their surroundings (soft canopy shadows); glass does not.
  occluder: id !== Block.Glass,
  breakable: true,
  placeable: true,
  textures: [texture, texture, texture],
});

export const BLOCKS: readonly BlockDef[] = [
  { id: Block.Air, name: 'Air', kind: KIND_AIR, solid: false, opaque: false, occluder: false, breakable: false, placeable: false, textures: [0, 0, 0] },
  cube(Block.Grass, 'Grass', Tex.GrassTop, Tex.Dirt, Tex.GrassSide),
  cube(Block.Dirt, 'Dirt', Tex.Dirt, Tex.Dirt, Tex.Dirt),
  cube(Block.Stone, 'Stone', Tex.Stone, Tex.Stone, Tex.Stone),
  cube(Block.Sand, 'Sand', Tex.Sand, Tex.Sand, Tex.Sand),
  cube(Block.Gravel, 'Gravel', Tex.Gravel, Tex.Gravel, Tex.Gravel),
  cube(Block.Log, 'Oak Log', Tex.LogTop, Tex.LogTop, Tex.LogSide),
  cutout(Block.Leaves, 'Oak Leaves', Tex.Leaves),
  cube(Block.Planks, 'Planks', Tex.Planks, Tex.Planks, Tex.Planks),
  cube(Block.Brick, 'Brick', Tex.Brick, Tex.Brick, Tex.Brick),
  cutout(Block.Glass, 'Glass', Tex.Glass),
  {
    id: Block.Water,
    name: 'Water',
    kind: KIND_WATER,
    solid: false,
    opaque: false,
    occluder: false,
    breakable: false,
    placeable: true,
    textures: [Tex.Water, Tex.Water, Tex.Water],
  },
  cube(Block.SnowGrass, 'Snowy Grass', Tex.Snow, Tex.Dirt, Tex.SnowGrassSide),
  cube(Block.PineLog, 'Pine Log', Tex.PineLogTop, Tex.PineLogTop, Tex.PineLogSide),
  cutout(Block.PineLeaves, 'Pine Needles', Tex.PineLeaves),
  cube(Block.Sandstone, 'Sandstone', Tex.SandstoneTop, Tex.SandstoneTop, Tex.SandstoneSide),
  cube(Block.Ice, 'Ice', Tex.Ice, Tex.Ice, Tex.Ice),
  cube(Block.Cactus, 'Cactus', Tex.CactusTop, Tex.CactusTop, Tex.CactusSide),
  cube(Block.StoneBricks, 'Stone Bricks', Tex.StoneBricks, Tex.StoneBricks, Tex.StoneBricks),
  // The bottom layer of the world is slate; it cannot be broken so the player
  // can never dig out of the world.
  cube(Block.Slate, 'Slate', Tex.Slate, Tex.Slate, Tex.Slate, { breakable: false }),
  cutout(Block.MapleLeaves, 'Maple Leaves', Tex.MapleLeaves),
  cube(Block.Snow, 'Snow', Tex.Snow, Tex.Snow, Tex.Snow),
];

export const BLOCK_COUNT = BLOCKS.length;

export const SOLID = new Uint8Array(256);
export const OPAQUE = new Uint8Array(256);
export const OCCLUDER = new Uint8Array(256);
export const KIND = new Uint8Array(256);
export const BREAKABLE = new Uint8Array(256);
export const TEX_TOP = new Uint8Array(256);
export const TEX_BOTTOM = new Uint8Array(256);
export const TEX_SIDE = new Uint8Array(256);

for (const def of BLOCKS) {
  SOLID[def.id] = def.solid ? 1 : 0;
  OPAQUE[def.id] = def.opaque ? 1 : 0;
  OCCLUDER[def.id] = def.occluder ? 1 : 0;
  KIND[def.id] = def.kind;
  BREAKABLE[def.id] = def.breakable ? 1 : 0;
  TEX_TOP[def.id] = def.textures[0];
  TEX_BOTTOM[def.id] = def.textures[1];
  TEX_SIDE[def.id] = def.textures[2];
}

export const blockName = (id: number): string => BLOCKS[id]?.name ?? 'Unknown';

/** Every block the player can put in the hotbar, in palette order. */
export const PLACEABLE_BLOCKS: readonly BlockId[] = BLOCKS.filter((b) => b.placeable).map((b) => b.id);

export const DEFAULT_HOTBAR: readonly BlockId[] = [
  Block.Grass,
  Block.Dirt,
  Block.Stone,
  Block.Sand,
  Block.Log,
  Block.Planks,
  Block.Leaves,
  Block.Glass,
  Block.Brick,
];

export const HOTBAR_SLOTS = 9;
