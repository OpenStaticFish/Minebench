export const Block = {
  Air: 0,
  Grass: 1,
  Dirt: 2,
  Stone: 3,
  Sand: 4,
  Wood: 5,
  Leaves: 6,
  Water: 7,
  Snow: 8,
  Bedrock: 9,
  Sunstone: 10,
  TallGrass: 11,
  EmberFlower: 12,
  PineLeaves: 13,
} as const;

export type BlockId = (typeof Block)[keyof typeof Block];

export type TileName =
  | 'grassTop'
  | 'grassSide'
  | 'dirt'
  | 'stone'
  | 'sand'
  | 'woodSide'
  | 'woodTop'
  | 'leaves'
  | 'pineLeaves'
  | 'water'
  | 'snow'
  | 'bedrock'
  | 'sunstone'
  | 'tallGrass'
  | 'emberFlower';

export interface BlockMeta {
  readonly id: BlockId;
  readonly name: string;
  readonly blurb: string;
  /** Blocks player movement. */
  readonly solid: boolean;
  /** Hides adjacent block faces. */
  readonly opaque: boolean;
  readonly liquid: boolean;
  readonly plant: boolean;
  /** Key face tiles; all map into the generated texture atlas. */
  readonly tiles: {
    readonly top: TileName;
    readonly side: TileName;
    readonly bottom: TileName;
  };
  /** Colours used for break particles and UI accents. */
  readonly swatch: readonly [string, string, string];
}

export const BLOCK_META: Record<BlockId, BlockMeta> = {
  [Block.Air]: {
    id: Block.Air,
    name: 'Air',
    blurb: '',
    solid: false,
    opaque: false,
    liquid: false,
    plant: false,
    tiles: { top: 'stone', side: 'stone', bottom: 'stone' },
    swatch: ['#000000', '#000000', '#000000'],
  },
  [Block.Grass]: {
    id: Block.Grass,
    name: 'Meadow Turf',
    blurb: 'Soft grass over rich loam.',
    solid: true,
    opaque: true,
    liquid: false,
    plant: false,
    tiles: { top: 'grassTop', side: 'grassSide', bottom: 'dirt' },
    swatch: ['#7cc55b', '#8a5a3b', '#6a442d'],
  },
  [Block.Dirt]: {
    id: Block.Dirt,
    name: 'Loam',
    blurb: 'Warm soil for shaping paths and banks.',
    solid: true,
    opaque: true,
    liquid: false,
    plant: false,
    tiles: { top: 'dirt', side: 'dirt', bottom: 'dirt' },
    swatch: ['#a97c55', '#8a5a3b', '#6a442d'],
  },
  [Block.Stone]: {
    id: Block.Stone,
    name: 'Slate Rock',
    blurb: 'Cool grey stone from the highlands.',
    solid: true,
    opaque: true,
    liquid: false,
    plant: false,
    tiles: { top: 'stone', side: 'stone', bottom: 'stone' },
    swatch: ['#93a3a4', '#74868a', '#58696f'],
  },
  [Block.Sand]: {
    id: Block.Sand,
    name: 'Amber Sand',
    blurb: 'Sun-warmed sand from shores and dunes.',
    solid: true,
    opaque: true,
    liquid: false,
    plant: false,
    tiles: { top: 'sand', side: 'sand', bottom: 'sand' },
    swatch: ['#ecd08b', '#d5b470', '#b39153'],
  },
  [Block.Wood]: {
    id: Block.Wood,
    name: 'Bark',
    blurb: 'Ridged timber from lumenwood trees.',
    solid: true,
    opaque: true,
    liquid: false,
    plant: false,
    tiles: { top: 'woodTop', side: 'woodSide', bottom: 'woodTop' },
    swatch: ['#9b6c48', '#6e4a32', '#4e3324'],
  },
  [Block.Leaves]: {
    id: Block.Leaves,
    name: 'Canopy Leaves',
    blurb: 'Layered broadleaf foliage.',
    solid: true,
    opaque: true,
    liquid: false,
    plant: false,
    tiles: { top: 'leaves', side: 'leaves', bottom: 'leaves' },
    swatch: ['#7acb8c', '#3f9a6c', '#2b6e5a'],
  },
  [Block.Water]: {
    id: Block.Water,
    name: 'Tidewater',
    blurb: 'Cool reflective shallows.',
    solid: false,
    opaque: false,
    liquid: true,
    plant: false,
    tiles: { top: 'water', side: 'water', bottom: 'water' },
    swatch: ['#6fd3dc', '#3aa6bd', '#267f9b'],
  },
  [Block.Snow]: {
    id: Block.Snow,
    name: 'Frost Snow',
    blurb: 'Crisp snow from the mountain caps.',
    solid: true,
    opaque: true,
    liquid: false,
    plant: false,
    tiles: { top: 'snow', side: 'snow', bottom: 'snow' },
    swatch: ['#f6f7ee', '#d8e4e4', '#b4c9cf'],
  },
  [Block.Bedrock]: {
    id: Block.Bedrock,
    name: 'Deepstone',
    blurb: 'Ancient foundation. Cannot be broken.',
    solid: true,
    opaque: true,
    liquid: false,
    plant: false,
    tiles: { top: 'bedrock', side: 'bedrock', bottom: 'bedrock' },
    swatch: ['#424c52', '#2d363c', '#1d252a'],
  },
  [Block.Sunstone]: {
    id: Block.Sunstone,
    name: 'Sunstone',
    blurb: 'Warm glowing crystal found in the deep.',
    solid: true,
    opaque: true,
    liquid: false,
    plant: false,
    tiles: { top: 'sunstone', side: 'sunstone', bottom: 'sunstone' },
    swatch: ['#ffd27a', '#f0a447', '#9d6435'],
  },
  [Block.TallGrass]: {
    id: Block.TallGrass,
    name: 'Fern Tuft',
    blurb: 'A soft tuft of meadow greens.',
    solid: false,
    opaque: false,
    liquid: false,
    plant: true,
    tiles: { top: 'tallGrass', side: 'tallGrass', bottom: 'tallGrass' },
    swatch: ['#8dd66b', '#5aa856', '#397a45'],
  },
  [Block.EmberFlower]: {
    id: Block.EmberFlower,
    name: 'Emberbloom',
    blurb: 'A tiny burst of amber in the grass.',
    solid: false,
    opaque: false,
    liquid: false,
    plant: true,
    tiles: { top: 'emberFlower', side: 'emberFlower', bottom: 'emberFlower' },
    swatch: ['#ffcf6e', '#f08a45', '#c65c37'],
  },
  [Block.PineLeaves]: {
    id: Block.PineLeaves,
    name: 'Pine Needles',
    blurb: 'Dense needles of the highland pines.',
    solid: true,
    opaque: true,
    liquid: false,
    plant: false,
    tiles: { top: 'pineLeaves', side: 'pineLeaves', bottom: 'pineLeaves' },
    swatch: ['#4f9d86', '#2e7567', '#1e544e'],
  },
};

export const HOTBAR_BLOCKS: readonly BlockId[] = [
  Block.Grass,
  Block.Dirt,
  Block.Stone,
  Block.Sand,
  Block.Wood,
  Block.Leaves,
  Block.Snow,
  Block.Sunstone,
];

export function metaFor(id: number): BlockMeta {
  return BLOCK_META[id as BlockId] ?? BLOCK_META[Block.Air];
}

export function isOpaqueBlock(id: number): boolean {
  return metaFor(id).opaque;
}

export function isSolidBlock(id: number): boolean {
  return metaFor(id).solid;
}

export function isPlantBlock(id: number): boolean {
  return metaFor(id).plant;
}

export function isLiquidBlock(id: number): boolean {
  return metaFor(id).liquid;
}

/** Resolve which atlas tile a block face uses, based on its normal axis. */
export function tileForFace(
  id: number,
  face: 'top' | 'side' | 'bottom',
): TileName {
  return metaFor(id).tiles[face];
}
