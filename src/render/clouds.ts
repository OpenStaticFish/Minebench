/**
 * Procedural block clouds.
 *
 * A tileable noise pattern decides which cells of a coarse grid hold cloud.
 * Runs of cloud cells along x are merged into single boxes and drawn as one
 * instanced mesh. The pattern repeats every PERIOD blocks; each frame the mesh
 * is shifted by a whole number of periods so it stays centred on the camera,
 * which makes the field effectively endless with no per-instance updates.
 */
import * as THREE from 'three';
import { mulberry32 } from '../world/noise';

const CELLS = 56;
const CELL_SIZE = 12;
const PERIOD = CELLS * CELL_SIZE;
const CLOUD_HEIGHT = 112;
const CLOUD_THICKNESS = 5;
const DRIFT_SPEED = 1.4;
/** Fixed so the sky looks the same on every run (and in every screenshot). */
const CLOUD_SEED = 628374;

/** Tileable smooth value noise on a CELLS x CELLS lattice with `cells` per period. */
function periodicNoise(rng: () => number, cells: number): (x: number, y: number) => number {
  const lattice = new Float32Array(cells * cells);
  for (let i = 0; i < lattice.length; i++) lattice[i] = rng();
  const scale = cells / CELLS;
  return (x, y) => {
    const fx = x * scale;
    const fy = y * scale;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = fx - x0;
    const ty = fy - y0;
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const xa = ((x0 % cells) + cells) % cells;
    const xb = (xa + 1) % cells;
    const ya = (((y0 % cells) + cells) % cells) * cells;
    const yb = ((ya / cells + 1) % cells) * cells;
    const top = lattice[ya + xa] + (lattice[ya + xb] - lattice[ya + xa]) * sx;
    const bottom = lattice[yb + xa] + (lattice[yb + xb] - lattice[yb + xa]) * sx;
    return top + (bottom - top) * sy;
  };
}

export class Clouds {
  readonly mesh: THREE.InstancedMesh;

  constructor(material: THREE.Material) {
    const rng = mulberry32(CLOUD_SEED);
    const coarse = periodicNoise(rng, 6);
    const fine = periodicNoise(rng, 14);
    const filled = new Uint8Array(CELLS * CELLS);
    for (let z = 0; z < CELLS; z++) {
      for (let x = 0; x < CELLS; x++) {
        filled[z * CELLS + x] = coarse(x, z) * 0.72 + fine(x, z) * 0.28 > 0.55 ? 1 : 0;
      }
    }

    // Merge runs along x: fewer instances and no hidden faces between cells.
    const runs: { x: number; z: number; length: number }[] = [];
    for (let z = 0; z < CELLS; z++) {
      let x = 0;
      while (x < CELLS) {
        if (!filled[z * CELLS + x]) {
          x++;
          continue;
        }
        let length = 1;
        while (x + length < CELLS && filled[z * CELLS + x + length]) length++;
        runs.push({ x, z, length });
        x += length;
      }
    }

    // BoxGeometry face order is +x, -x, +y, -y, +z, -z (four vertices each).
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const side = [0.93, 0.95, 1.0];
    const top = [1.0, 1.0, 1.0];
    const underside = [0.8, 0.86, 0.95];
    const faceColors = [...side, ...side, ...top, ...underside, ...side, ...side];
    const colors = new Float32Array(24 * 3);
    for (let vertex = 0; vertex < 24; vertex++) {
      const face = vertex >> 2;
      colors[vertex * 3] = faceColors[face * 3];
      colors[vertex * 3 + 1] = faceColors[face * 3 + 1];
      colors[vertex * 3 + 2] = faceColors[face * 3 + 2];
    }
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));

    this.mesh = new THREE.InstancedMesh(geometry, material, runs.length);
    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const rotation = new THREE.Quaternion();
    runs.forEach((run, i) => {
      position.set((run.x + run.length / 2) * CELL_SIZE, CLOUD_HEIGHT, (run.z + 0.5) * CELL_SIZE);
      scale.set(run.length * CELL_SIZE, CLOUD_THICKNESS, CELL_SIZE);
      matrix.compose(position, rotation, scale);
      this.mesh.setMatrixAt(i, matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    // The mesh is re-centred on the camera every frame, so three's static
    // bounds would be wrong.
    this.mesh.frustumCulled = false;
  }

  update(camera: THREE.Vector3, time: number): void {
    const drift = time * DRIFT_SPEED;
    // Keep the tile centred on the camera: the camera sits at PERIOD / 2 in
    // tile space, so every direction has half a period of cloud around it.
    this.mesh.position.set(
      Math.floor((camera.x - drift) / PERIOD + 0.5) * PERIOD + drift - PERIOD / 2,
      0,
      Math.floor(camera.z / PERIOD + 0.5) * PERIOD - PERIOD / 2,
    );
  }
}
