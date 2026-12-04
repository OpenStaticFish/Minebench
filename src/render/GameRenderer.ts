/**
 * Thin wrapper around the three.js WebGL renderer: creation, sizing and the
 * per-frame draw call. Scene contents live elsewhere.
 */
import * as THREE from 'three';

export class GameRenderer {
  readonly gl: THREE.WebGLRenderer;

  constructor(canvas: HTMLCanvasElement) {
    this.gl = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.gl.setClearColor(0x0b1020);
  }

  /** Match the drawing buffer to the canvas' CSS size. */
  resize(width: number, height: number, pixelRatio: number): void {
    this.gl.setPixelRatio(pixelRatio);
    this.gl.setSize(width, height, false);
  }

  render(scene: THREE.Scene, camera: THREE.Camera): void {
    this.gl.render(scene, camera);
  }
}
