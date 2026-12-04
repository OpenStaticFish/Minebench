/**
 * Isometric block icons for the hotbar and palette, drawn from the same tile
 * pixels as the world textures so the UI always matches what gets placed.
 */
import { TEX_SIDE, TEX_TOP } from '../world/blocks';
import { TILE_SIZE } from '../world/textures';

const ICON_SIZE = 64;

export class BlockIcons {
  private readonly urls = new Map<number, string>();
  private readonly tileCanvases = new Map<number, HTMLCanvasElement>();

  constructor(private readonly tiles: Uint8ClampedArray[]) {}

  /** A PNG data URL for a block, generated once per block id. */
  url(blockId: number): string {
    let url = this.urls.get(blockId);
    if (!url) {
      url = this.draw(blockId).toDataURL('image/png');
      this.urls.set(blockId, url);
    }
    return url;
  }

  private tileCanvas(layer: number): HTMLCanvasElement {
    let canvas = this.tileCanvases.get(layer);
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.width = TILE_SIZE;
      canvas.height = TILE_SIZE;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('2D canvas is not available');
      const pixels = new ImageData(new Uint8ClampedArray(this.tiles[layer]), TILE_SIZE, TILE_SIZE);
      context.putImageData(pixels, 0, 0);
      this.tileCanvases.set(layer, canvas);
    }
    return canvas;
  }

  private draw(blockId: number): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = ICON_SIZE;
    canvas.height = ICON_SIZE;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('2D canvas is not available');
    context.imageSmoothingEnabled = false;

    const s = ICON_SIZE;
    // Each face maps the 16x16 tile through an affine transform onto a rhombus.
    const faces: { layer: number; transform: [number, number, number, number, number, number]; shade: number }[] = [
      { layer: TEX_TOP[blockId], transform: [s / 32, s / 64, s / 32, -s / 64, 0, s / 4], shade: 0 },
      { layer: TEX_SIDE[blockId], transform: [s / 32, s / 64, 0, s / 32, 0, s / 4], shade: 0.22 },
      { layer: TEX_SIDE[blockId], transform: [s / 32, -s / 64, 0, s / 32, s / 2, s / 2], shade: 0.42 },
    ];
    for (const face of faces) {
      context.setTransform(...face.transform);
      context.globalCompositeOperation = 'source-over';
      context.drawImage(this.tileCanvas(face.layer), 0, 0);
      if (face.shade > 0) {
        // source-atop keeps the shading inside the face's own pixels, so
        // cut-out textures (leaves, glass) keep their gaps.
        context.globalCompositeOperation = 'source-atop';
        context.fillStyle = `rgba(12, 16, 34, ${face.shade})`;
        context.fillRect(0, 0, TILE_SIZE, TILE_SIZE);
      }
    }
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.globalCompositeOperation = 'source-over';
    return canvas;
  }
}
