export enum Block {
  Air, Grass, Soil, Rock, Sand, Log, Leaf, Water, Snow, Pine, Planks,
  Plaster, Tiles, Window, Hub, Tuft, Poppy, Daisy, Buttercup,
}

export const palette = [
  [Block.Grass, 'Grass'], [Block.Soil, 'Earth'], [Block.Rock, 'Granite'],
  [Block.Sand, 'Sand'], [Block.Log, 'Cedar'], [Block.Planks, 'Boards'],
  [Block.Leaf, 'Leaves'], [Block.Tiles, 'Clay tile'], [Block.Water, 'Water'],
] as const

export const isPlant = (b: Block) => b >= Block.Tuft
export const solid = (b: Block) => b !== Block.Air && b !== Block.Water && !isPlant(b)
export const SIZE = 16
export const HEIGHT = 80
export const SEA = 12
export const SEED = 427
export const shadowSteps = 13
export const shadowSlope = .53
export const index = (x: number, y: number, z: number) => (y * SIZE + (z & 15)) * SIZE + (x & 15)
export const chunkKey = (cx: number, cz: number) => `${cx}:${cz}`
