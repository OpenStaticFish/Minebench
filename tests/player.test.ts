import { describe, expect, test } from 'bun:test';
import { Block } from '../src/game/blocks';
import { EYE_HEIGHT } from '../src/game/constants';
import { Player, lookDirection, type MoveInput } from '../src/game/player';
import type { World } from '../src/game/world';

const IDLE: MoveInput = { forward: 0, strafe: 0, jump: false, down: false };

function stubWorld(isSolid: (x: number, y: number, z: number) => boolean): World {
  const getBlock = (x: number, y: number, z: number): number => {
    if (y < 0) return Block.Bedrock;
    return isSolid(Math.floor(x), Math.floor(y), Math.floor(z)) ? Block.Stone : Block.Air;
  };
  return {
    getBlock,
    isSolidAt: (x: number, y: number, z: number): boolean => getBlock(x, y, z) === Block.Stone,
  } as unknown as World;
}

function flatWorld(wallAtX?: number): World {
  return stubWorld((x, y) => {
    if (wallAtX !== undefined && x >= wallAtX && y < 12) return true;
    return y < 10;
  });
}

function simulate(player: Player, world: World, frames: number, input: MoveInput = IDLE, dt = 1 / 60): void {
  for (let i = 0; i < frames; i++) player.update(dt, input, world);
}

describe('Player movement', () => {
  test('falls under gravity and lands on solid ground', () => {
    const world = flatWorld();
    const player = new Player();
    player.resetAt(0.5, 14, 0.5, 0, 0);
    simulate(player, world, 3);
    expect(player.vy).toBeLessThan(0);
    simulate(player, world, 180);
    expect(player.onGround).toBe(true);
    expect(player.y).toBeCloseTo(10.0002, 3);
    expect(player.vy).toBe(0);
  });

  test('jumps from the ground and cannot double-jump in mid-air', () => {
    const world = flatWorld();
    const player = new Player();
    player.resetAt(0.5, 10.0002, 0.5, 0, 0);
    simulate(player, world, 2);

    player.update(1 / 60, { ...IDLE, jump: true }, world);
    expect(player.vy).toBeGreaterThan(7);
    expect(player.onGround).toBe(false);
    const afterJumpY = player.y;

    // A second jump press while airborne must not reset upward velocity.
    simulate(player, world, 5, IDLE);
    player.update(1 / 60, { ...IDLE, jump: true }, world);
    expect(player.vy).toBeLessThan(8);
    expect(player.y).toBeGreaterThan(afterJumpY);

    let peak = player.y;
    for (let i = 0; i < 180; i++) {
      player.update(1 / 60, IDLE, world);
      peak = Math.max(peak, player.y);
    }
    expect(peak).toBeGreaterThan(11.2);
    expect(player.onGround).toBe(true);
    expect(player.y).toBeCloseTo(10.0002, 3);
  });

  test('horizontal movement is blocked by a solid wall', () => {
    const world = flatWorld(2);
    const player = new Player();
    player.resetAt(0.5, 10.0002, 0.5, -Math.PI / 2, 0); // facing +X
    simulate(player, world, 5);
    expect(player.onGround).toBe(true);
    simulate(player, world, 180, { forward: 1, strafe: 0, jump: false, down: false });
    expect(player.x).toBeGreaterThan(1.6);
    expect(player.x).toBeLessThan(1.71);
    expect(player.y).toBeCloseTo(10.0002, 3);
  });

  test('creative flight ignores gravity and responds to vertical input', () => {
    const world = flatWorld();
    const player = new Player();
    player.resetAt(0.5, 30, 0.5, 0, 0);
    player.setFlying(true);
    expect(player.flying).toBe(true);

    simulate(player, world, 60, { ...IDLE, jump: true });
    const risenY = player.y;
    expect(risenY).toBeGreaterThan(32);

    // Momentum bleeds off while hovering: drift must decay without falling.
    simulate(player, world, 60, IDLE);
    expect(player.y).toBeGreaterThanOrEqual(risenY);
    expect(player.y - risenY).toBeLessThan(2);
    expect(player.onGround).toBe(false);

    simulate(player, world, 60, { ...IDLE, down: true });
    const loweredY = player.y;
    expect(loweredY).toBeLessThan(risenY - 3);

    player.setFlying(false);
    simulate(player, world, 30, IDLE);
    expect(player.vy).toBeLessThan(-5);
  });

  test('look direction and pitch clamping follow yaw conventions', () => {
    const forward = lookDirection(0, 0);
    expect(forward.x).toBeCloseTo(0, 6);
    expect(forward.y).toBeCloseTo(0, 6);
    expect(forward.z).toBeCloseTo(-1, 6);

    const west = lookDirection(Math.PI / 2, 0);
    expect(west.x).toBeCloseTo(-1, 6);
    expect(west.z).toBeCloseTo(0, 6);

    const player = new Player();
    player.resetAt(0, 0, 0, 0, 0);
    player.applyLook(0, -100000, 1);
    expect(player.pitch).toBeCloseTo(Math.PI / 2 - 0.015, 6);
    player.applyLook(0, 200000, 1);
    expect(player.pitch).toBeCloseTo(-(Math.PI / 2 - 0.015), 6);
    expect(player.eyeY()).toBeCloseTo(EYE_HEIGHT, 6);
  });

  test('water slows the body and Space swims upward', () => {
    const waterWorld = stubWorld((_x, y) => y < 10);
    const getBlock = waterWorld.getBlock.bind(waterWorld);
    waterWorld.getBlock = (x: number, y: number, z: number): number =>
      y >= 10 ? Block.Water : getBlock(x, y, z);
    waterWorld.isSolidAt = (x: number, y: number, z: number): boolean =>
      waterWorld.getBlock(x, y, z) === Block.Stone;
    const player = new Player();
    player.resetAt(0.5, 12, 0.5, 0, 0);
    simulate(player, waterWorld, 10, IDLE);
    expect(player.inWater).toBe(true);
    const before = player.y;
    simulate(player, waterWorld, 45, { ...IDLE, jump: true });
    expect(player.y).toBeGreaterThan(before);
    expect(player.inWater).toBe(true);
  });
});
