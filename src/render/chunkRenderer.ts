/**
 * Owns the three.js objects for chunk geometry.
 *
 * Each chunk gets at most two meshes (opaque + water). A remesh disposes the
 * old BufferGeometry before creating the new one, so edits and unloads never
 * leave GPU buffers behind.
 */
import * as THREE from 'three';
import { CHUNK_SIZE, WORLD_HEIGHT } from '../game/config';
import type { Chunk, Disposable } from '../world/chunk';
import type { ChunkMeshData, MeshData } from '../world/mesher';

const BOUNDING_SPHERE = new THREE.Sphere(
  new THREE.Vector3(CHUNK_SIZE / 2, WORLD_HEIGHT / 2, CHUNK_SIZE / 2),
  Math.hypot(CHUNK_SIZE / 2, WORLD_HEIGHT / 2, CHUNK_SIZE / 2) + 1,
);

function toGeometry(data: MeshData): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(data.uvs, 2, true));
  geometry.setAttribute('aLayer', new THREE.BufferAttribute(data.layers, 1));
  geometry.setAttribute('aShade', new THREE.BufferAttribute(data.shades, 1, true));
  geometry.setIndex(new THREE.BufferAttribute(data.indices, 1));
  // Positions are in 1/16 block units; the shader scales them. Set the bounds
  // in block units by hand so three never has to scan the vertex data.
  geometry.boundingSphere = BOUNDING_SPHERE;
  return geometry;
}

class ChunkMeshView implements Disposable {
  private opaque: THREE.Mesh | null = null;
  private water: THREE.Mesh | null = null;

  constructor(
    private readonly chunk: Chunk,
    private readonly scene: THREE.Scene,
    private readonly opaqueMaterial: THREE.Material,
    private readonly waterMaterial: THREE.Material,
  ) {}

  update(data: ChunkMeshData): void {
    this.opaque = this.replace(this.opaque, data.opaque, this.opaqueMaterial);
    this.water = this.replace(this.water, data.water, this.waterMaterial);
  }

  dispose(): void {
    this.remove(this.opaque);
    this.remove(this.water);
    this.opaque = null;
    this.water = null;
  }

  private replace(mesh: THREE.Mesh | null, data: MeshData | null, material: THREE.Material): THREE.Mesh | null {
    this.remove(mesh);
    if (!data) return null;
    const next = new THREE.Mesh(toGeometry(data), material);
    next.position.set(this.chunk.cx * CHUNK_SIZE, 0, this.chunk.cz * CHUNK_SIZE);
    // Chunks never move, so skip per-frame matrix recomposition.
    next.matrixAutoUpdate = false;
    next.updateMatrix();
    this.scene.add(next);
    return next;
  }

  private remove(mesh: THREE.Mesh | null): void {
    if (!mesh) return;
    this.scene.remove(mesh);
    mesh.geometry.dispose();
  }
}

export class ChunkRenderer {
  constructor(
    private readonly scene: THREE.Scene,
    private readonly opaqueMaterial: THREE.Material,
    private readonly waterMaterial: THREE.Material,
  ) {}

  /** Install freshly built geometry for a chunk, replacing whatever it had. */
  apply(chunk: Chunk, data: ChunkMeshData): void {
    let view = chunk.mesh as ChunkMeshView | null;
    if (!view) {
      view = new ChunkMeshView(chunk, this.scene, this.opaqueMaterial, this.waterMaterial);
      chunk.mesh = view;
    }
    view.update(data);
    chunk.meshed = true;
  }

  /** Free a chunk's geometry; called when the chunk leaves the loaded area. */
  dispose(chunk: Chunk): void {
    chunk.mesh?.dispose();
    chunk.mesh = null;
    chunk.meshed = false;
  }
}
