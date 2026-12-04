/**
 * Builds the WebGL texture array from the procedural tiles. One layer per tile
 * means faces never share a texture sheet, so mipmapping cannot bleed between
 * neighbouring tiles and every face can use plain 0..1 UVs.
 */
import * as THREE from 'three';
import { TILE_COUNT, TILE_SIZE, generateTiles } from '../world/textures';

export interface Atlas {
  /** Raw tile pixels, row 0 = top. Shared with the UI icon renderer. */
  readonly tiles: Uint8ClampedArray[];
  readonly texture: THREE.DataArrayTexture;
}

export function createAtlas(): Atlas {
  const tiles = generateTiles();
  const layerBytes = TILE_SIZE * TILE_SIZE * 4;
  const data = new Uint8Array(layerBytes * TILE_COUNT);
  for (let layer = 0; layer < TILE_COUNT; layer++) {
    const tile = tiles[layer];
    for (let y = 0; y < TILE_SIZE; y++) {
      // Tile rows run top-down; texture rows run bottom-up.
      const src = (TILE_SIZE - 1 - y) * TILE_SIZE * 4;
      data.set(tile.subarray(src, src + TILE_SIZE * 4), layer * layerBytes + y * TILE_SIZE * 4);
    }
  }

  const texture = new THREE.DataArrayTexture(data, TILE_SIZE, TILE_SIZE, TILE_COUNT);
  texture.format = THREE.RGBAFormat;
  texture.type = THREE.UnsignedByteType;
  // The shaders do their own lighting and write display-ready colours, so the
  // texture is sampled as plain bytes.
  texture.colorSpace = THREE.NoColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return { tiles, texture };
}
