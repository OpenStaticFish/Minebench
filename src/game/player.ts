import {
  EYE_HEIGHT,
  PLAYER_HALF_WIDTH,
  PLAYER_HEIGHT,
} from './constants';
import { isLiquidBlock } from './blocks';
import type { World } from './world';

export interface MoveInput {
  /** -1 back .. +1 forward */
  forward: number;
  /** -1 left .. +1 right */
  strafe: number;
  /** Space held: jump, swim up, or fly up. */
  jump: boolean;
  /** Shift/Ctrl held: fly down or sprint on foot. */
  down: boolean;
}

export interface LookVector {
  x: number;
  y: number;
  z: number;
}

const WALK_SPEED = 4.8;
const SPRINT_SPEED = 7.0;
const FLY_SPEED = 10.5;
const JUMP_SPEED = 8.4;
const GRAVITY = 26;
const MAX_FALL_SPEED = 34;
const SWIM_SPEED = 4.2;
const EPS = 0.0002;

export function lookDirection(yaw: number, pitch: number): LookVector {
  const cp = Math.cos(pitch);
  return {
    x: -Math.sin(yaw) * cp,
    y: Math.sin(pitch),
    z: -Math.cos(yaw) * cp,
  };
}

/**
 * First-person physics body with AABB voxel collision, gravity/jumping, and a
 * creative flight mode. Position is the centre of the player's feet.
 */
export class Player {
  x = 0;
  y = 40;
  z = 0;
  vx = 0;
  vy = 0;
  vz = 0;
  yaw = 0;
  pitch = 0;
  flying = false;
  onGround = false;
  inWater = false;
  headInWater = false;

  resetAt(x: number, y: number, z: number, yaw: number, pitch: number): void {
    this.x = x;
    this.y = y;
    this.z = z;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.yaw = yaw;
    this.pitch = pitch;
    this.flying = false;
    this.onGround = false;
    this.inWater = false;
    this.headInWater = false;
  }

  eyeY(): number {
    return this.y + EYE_HEIGHT;
  }

  look(): LookVector {
    return lookDirection(this.yaw, this.pitch);
  }

  /** Adds mouse-look movement; sensitivity is applied by the caller or here. */
  applyLook(dx: number, dy: number, sensitivity: number): void {
    const factor = 0.0022 * sensitivity;
    this.yaw -= dx * factor;
    this.pitch -= dy * factor;
    const limit = Math.PI / 2 - 0.015;
    this.pitch = Math.max(-limit, Math.min(limit, this.pitch));
    if (this.yaw > Math.PI * 2) this.yaw -= Math.PI * 2;
    if (this.yaw < -Math.PI * 2) this.yaw += Math.PI * 2;
  }

  setFlying(value: boolean): void {
    if (this.flying === value) return;
    this.flying = value;
    if (value) {
      // Arrest any fall when taking off.
      this.vy = Math.max(0, Math.min(this.vy, 2));
      this.onGround = false;
    }
  }

  update(dt: number, input: MoveInput, world: World): void {
    const step = Math.min(dt, 0.05);
    if (step <= 0) return;

    const feetBlock = world.getBlock(Math.floor(this.x), Math.floor(this.y + 0.05), Math.floor(this.z));
    const waistBlock = world.getBlock(Math.floor(this.x), Math.floor(this.y + 0.9), Math.floor(this.z));
    const eyeBlock = world.getBlock(
      Math.floor(this.x),
      Math.floor(this.y + EYE_HEIGHT),
      Math.floor(this.z),
    );
    this.inWater = isLiquidBlock(feetBlock) || isLiquidBlock(waistBlock);
    this.headInWater = isLiquidBlock(eyeBlock);

    const sinYaw = Math.sin(this.yaw);
    const cosYaw = Math.cos(this.yaw);
    const forwardX = -sinYaw;
    const forwardZ = -cosYaw;
    const rightX = cosYaw;
    const rightZ = -sinYaw;

    let wishX = forwardX * input.forward + rightX * input.strafe;
    let wishZ = forwardZ * input.forward + rightZ * input.strafe;
    const wishLen = Math.hypot(wishX, wishZ);
    if (wishLen > 1) {
      wishX /= wishLen;
      wishZ /= wishLen;
    }

    const sprinting = input.down && !this.flying && !this.inWater;
    let speed = this.flying ? FLY_SPEED : sprinting ? SPRINT_SPEED : WALK_SPEED;
    if (this.inWater && !this.flying) speed *= 0.62;

    const accel = this.flying ? 11 : this.onGround ? 15 : this.inWater ? 7 : 5.5;
    const blend = 1 - Math.exp(-accel * step);
    this.vx += (wishX * speed - this.vx) * blend;
    this.vz += (wishZ * speed - this.vz) * blend;

    if (this.flying) {
      const vertical = (input.jump ? 1 : 0) - (input.down ? 1 : 0);
      this.vy += (vertical * FLY_SPEED - this.vy) * (1 - Math.exp(-12 * step));
    } else if (this.inWater) {
      if (input.jump) {
        this.vy = Math.min(4.6, Math.max(this.vy + 26 * step, 2.8));
      } else {
        this.vy -= 6.5 * step;
      }
      this.vy *= Math.exp(-3.2 * step);
      this.vy = Math.max(-3.2, Math.min(SWIM_SPEED + 0.4, this.vy));
    } else {
      if (input.jump && this.onGround) {
        this.vy = JUMP_SPEED;
        this.onGround = false;
      }
      this.vy -= GRAVITY * step;
      if (this.vy < -MAX_FALL_SPEED) this.vy = -MAX_FALL_SPEED;
    }

    this.onGround = false;
    this.moveAxis(world, 'x', this.vx * step);
    this.moveAxis(world, 'z', this.vz * step);
    this.moveAxis(world, 'y', this.vy * step);

    // Keep all axes inside vertical bounds if something odd happens.
    if (this.y < 1) {
      this.y = 1;
      this.vy = 0;
      this.onGround = true;
    }
  }

  private moveAxis(world: World, axis: 'x' | 'y' | 'z', delta: number): void {
    if (delta === 0) return;
    const maxStep = 0.24;
    const steps = Math.max(1, Math.ceil(Math.abs(delta) / maxStep));
    const step = delta / steps;

    for (let i = 0; i < steps; i++) {
      if (axis === 'x') this.x += step;
      else if (axis === 'y') this.y += step;
      else this.z += step;
      if (this.resolvePenetration(world, axis, step)) break;
    }
  }

  private resolvePenetration(world: World, axis: 'x' | 'y' | 'z', step: number): boolean {
    const minX = this.x - PLAYER_HALF_WIDTH;
    const maxX = this.x + PLAYER_HALF_WIDTH;
    const minY = this.y;
    const maxY = this.y + PLAYER_HEIGHT;
    const minZ = this.z - PLAYER_HALF_WIDTH;
    const maxZ = this.z + PLAYER_HALF_WIDTH;

    const bx0 = Math.floor(minX);
    const bx1 = Math.floor(maxX - EPS);
    const by0 = Math.floor(minY);
    const by1 = Math.floor(maxY - EPS);
    const bz0 = Math.floor(minZ);
    const bz1 = Math.floor(maxZ - EPS);

    let collided = false;

    for (let by = by0; by <= by1; by++) {
      for (let bz = bz0; bz <= bz1; bz++) {
        for (let bx = bx0; bx <= bx1; bx++) {
          if (!world.isSolidAt(bx, by, bz)) continue;
          const blockMaxX = bx + 1;
          const blockMaxY = by + 1;
          const blockMaxZ = bz + 1;
          const overlaps =
            blockMaxX > minX + EPS &&
            bx < maxX - EPS &&
            blockMaxY > minY + EPS &&
            by < maxY - EPS &&
            blockMaxZ > minZ + EPS &&
            bz < maxZ - EPS;
          if (!overlaps) continue;

          collided = true;
          if (axis === 'x') {
            if (step > 0) this.x = bx - PLAYER_HALF_WIDTH - EPS;
            else this.x = blockMaxX + PLAYER_HALF_WIDTH + EPS;
            this.vx = 0;
          } else if (axis === 'z') {
            if (step > 0) this.z = bz - PLAYER_HALF_WIDTH - EPS;
            else this.z = blockMaxZ + PLAYER_HALF_WIDTH + EPS;
            this.vz = 0;
          } else {
            if (step > 0) {
              this.y = by - PLAYER_HEIGHT - EPS;
              this.vy = Math.min(0, this.vy);
            } else {
              this.y = blockMaxY + EPS;
              this.vy = 0;
              this.onGround = true;
            }
          }
          return true;
        }
      }
    }
    return collided;
  }
}
