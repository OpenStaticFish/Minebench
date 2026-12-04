/**
 * First-person player: gravity, jumping, swimming, creative flight and
 * axis-separated AABB collision against the block grid.
 *
 * The simulation runs in sub-steps of at most PLAYER.maxStep seconds. Each
 * sub-step moves the body less than half a block, so "move, then clamp to the
 * first solid block crossed" is enough to prevent tunnelling without sweeping.
 */
import { PLAYER } from '../game/config';
import { Block, SOLID } from '../world/blocks';
import type { World } from '../world/world';

export interface MovementIntent {
  /** -1..1, positive is forward. */
  forward: number;
  /** -1..1, positive is to the right. */
  strafe: number;
  jump: boolean;
  descend: boolean;
  sprint: boolean;
}

/** Skin thickness that keeps the body from resting exactly on a block boundary. */
const EPS = 0.001;
const HW = PLAYER.halfWidth;
const H = PLAYER.height;

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

export class Player {
  /** Feet centre. */
  x = 0;
  y = 0;
  z = 0;
  vx = 0;
  vy = 0;
  vz = 0;
  /** Heading in radians: 0 looks towards -z, positive turns left. */
  yaw = 0;
  pitch = 0;
  onGround = false;
  flying = false;
  inWater = false;
  headInWater = false;
  /** True while pushing against a block sideways during the last sub-step. */
  private hitWall = false;

  placeAt(x: number, y: number, z: number, yaw: number, pitch: number): void {
    this.x = x;
    this.y = y;
    this.z = z;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.yaw = yaw;
    this.pitch = pitch;
    this.onGround = false;
    this.inWater = false;
    this.headInWater = false;
    this.hitWall = false;
  }

  get eyeY(): number {
    return this.y + PLAYER.eyeHeight;
  }

  update(dt: number, intent: MovementIntent, world: World): void {
    // Hold still until the ground below exists, so the player can never fall
    // through a chunk that is still generating.
    if (!world.isLoaded(this.x, this.z)) return;
    const steps = Math.max(1, Math.ceil(dt / PLAYER.maxStep));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) this.step(h, intent, world);
  }

  /** True when a block at these integer coordinates would overlap the body. */
  intersectsBlock(bx: number, by: number, bz: number): boolean {
    return (
      this.x + HW > bx + EPS &&
      this.x - HW < bx + 1 - EPS &&
      this.y + H > by + EPS &&
      this.y < by + 1 - EPS &&
      this.z + HW > bz + EPS &&
      this.z - HW < bz + 1 - EPS
    );
  }

  private step(h: number, intent: MovementIntent, world: World): void {
    const cx = Math.floor(this.x);
    const cz = Math.floor(this.z);
    const feet = world.getBlock(cx, Math.floor(this.y + 0.1), cz);
    const body = world.getBlock(cx, Math.floor(this.y + 0.9), cz);
    const eye = world.getBlock(cx, Math.floor(this.y + PLAYER.eyeHeight), cz);
    this.inWater = feet === Block.Water || body === Block.Water;
    this.headInWater = eye === Block.Water;

    let speed: number;
    let response: number;
    if (this.flying) {
      speed = PLAYER.flySpeed;
      response = 10;
    } else if (this.inWater) {
      speed = PLAYER.swimSpeed;
      response = 6;
    } else {
      speed = intent.sprint ? PLAYER.sprintSpeed : PLAYER.walkSpeed;
      // Full control on the ground, a little air control while jumping.
      response = this.onGround ? 14 : 3.5;
    }

    // Forward for yaw 0 is -z; right is +x.
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    let wishX = -sin * intent.forward + cos * intent.strafe;
    let wishZ = -cos * intent.forward - sin * intent.strafe;
    const length = Math.hypot(wishX, wishZ);
    if (length > 1) {
      wishX /= length;
      wishZ /= length;
    }
    const blend = 1 - Math.exp(-response * h);
    this.vx += (wishX * speed - this.vx) * blend;
    this.vz += (wishZ * speed - this.vz) * blend;

    if (this.flying) {
      const target = ((intent.jump ? 1 : 0) - (intent.descend ? 1 : 0)) * PLAYER.flyVerticalSpeed;
      this.vy += (target - this.vy) * (1 - Math.exp(-12 * h));
    } else if (this.inWater) {
      // Weak gravity plus drag: sink slowly, rise while jump is held.
      this.vy -= PLAYER.gravity * 0.3 * h;
      this.vy *= Math.exp(-2.5 * h);
      if (intent.jump) this.vy = Math.min(this.vy + 24 * h, 4.5);
      // Swim up against a bank to hop out onto the shore.
      if (intent.jump && this.hitWall) this.vy = Math.max(this.vy, 7.5);
      this.vy = clamp(this.vy, -4, 8);
    } else {
      this.vy = Math.max(this.vy - PLAYER.gravity * h, -PLAYER.terminalSpeed);
      if (intent.jump && this.onGround) this.vy = PLAYER.jumpSpeed;
    }

    const hitX = this.moveAxis(0, this.vx * h, world);
    const hitZ = this.moveAxis(2, this.vz * h, world);
    this.hitWall = hitX || hitZ;
    if (hitX) this.vx = 0;
    if (hitZ) this.vz = 0;
    if (this.moveAxis(1, this.vy * h, world)) {
      this.onGround = this.vy < 0;
      this.vy = 0;
    } else {
      this.onGround = false;
    }
  }

  /** Move along one axis; returns true when a solid block stopped the move. */
  private moveAxis(axis: 0 | 1 | 2, delta: number, world: World): boolean {
    if (delta === 0) return false;
    if (axis === 0) {
      if (delta > 0) {
        const to = Math.floor(this.x + HW + delta);
        for (let bx = Math.floor(this.x + HW - EPS) + 1; bx <= to; bx++) {
          if (this.overlapsColumnX(bx, world)) {
            this.x = bx - HW - EPS;
            return true;
          }
        }
      } else {
        const to = Math.floor(this.x - HW + delta);
        for (let bx = Math.floor(this.x - HW) - 1; bx >= to; bx--) {
          if (this.overlapsColumnX(bx, world)) {
            this.x = bx + 1 + HW + EPS;
            return true;
          }
        }
      }
      this.x += delta;
      return false;
    }

    if (axis === 2) {
      if (delta > 0) {
        const to = Math.floor(this.z + HW + delta);
        for (let bz = Math.floor(this.z + HW - EPS) + 1; bz <= to; bz++) {
          if (this.overlapsColumnZ(bz, world)) {
            this.z = bz - HW - EPS;
            return true;
          }
        }
      } else {
        const to = Math.floor(this.z - HW + delta);
        for (let bz = Math.floor(this.z - HW) - 1; bz >= to; bz--) {
          if (this.overlapsColumnZ(bz, world)) {
            this.z = bz + 1 + HW + EPS;
            return true;
          }
        }
      }
      this.z += delta;
      return false;
    }

    if (delta > 0) {
      const to = Math.floor(this.y + H + delta);
      for (let by = Math.floor(this.y + H - EPS) + 1; by <= to; by++) {
        if (this.overlapsLayerY(by, world)) {
          this.y = by - H - EPS;
          return true;
        }
      }
    } else {
      const to = Math.floor(this.y + delta);
      for (let by = Math.floor(this.y) - 1; by >= to; by--) {
        if (this.overlapsLayerY(by, world)) {
          this.y = by + 1 + EPS;
          return true;
        }
      }
    }
    this.y += delta;
    return false;
  }

  private overlapsColumnX(bx: number, world: World): boolean {
    const y0 = Math.floor(this.y);
    const y1 = Math.floor(this.y + H - EPS);
    const z0 = Math.floor(this.z - HW);
    const z1 = Math.floor(this.z + HW - EPS);
    for (let y = y0; y <= y1; y++) {
      for (let z = z0; z <= z1; z++) {
        if (SOLID[world.getBlock(bx, y, z)] === 1) return true;
      }
    }
    return false;
  }

  private overlapsColumnZ(bz: number, world: World): boolean {
    const y0 = Math.floor(this.y);
    const y1 = Math.floor(this.y + H - EPS);
    const x0 = Math.floor(this.x - HW);
    const x1 = Math.floor(this.x + HW - EPS);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (SOLID[world.getBlock(x, y, bz)] === 1) return true;
      }
    }
    return false;
  }

  private overlapsLayerY(by: number, world: World): boolean {
    const x0 = Math.floor(this.x - HW);
    const x1 = Math.floor(this.x + HW - EPS);
    const z0 = Math.floor(this.z - HW);
    const z1 = Math.floor(this.z + HW - EPS);
    for (let x = x0; x <= x1; x++) {
      for (let z = z0; z <= z1; z++) {
        if (SOLID[world.getBlock(x, by, z)] === 1) return true;
      }
    }
    return false;
  }
}
