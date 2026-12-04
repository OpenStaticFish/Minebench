/**
 * Outline and face highlight for the block the player is aiming at.
 */
import * as THREE from 'three';
import type { RayHit } from '../player/raycast';

const HALF = 0.502;

export class Selection {
  readonly group = new THREE.Group();
  private readonly face: THREE.Mesh;

  constructor() {
    const outline = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(HALF * 2, HALF * 2, HALF * 2)),
      new THREE.LineBasicMaterial({ color: 0x0b1020, transparent: true, opacity: 0.85 }),
    );
    this.face = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.16,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.group.add(outline, this.face);
    this.group.visible = false;
  }

  set(hit: RayHit | null): void {
    if (!hit) {
      this.group.visible = false;
      return;
    }
    this.group.visible = true;
    this.group.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
    // Lay the translucent quad on the face that was hit (the side a new block
    // would be placed against).
    this.face.position.set(hit.nx * (HALF + 0.002), hit.ny * (HALF + 0.002), hit.nz * (HALF + 0.002));
    this.face.lookAt(
      this.group.position.x + this.face.position.x + hit.nx,
      this.group.position.y + this.face.position.y + hit.ny,
      this.group.position.z + this.face.position.z + hit.nz,
    );
  }
}
