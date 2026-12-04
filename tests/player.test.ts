import { describe, expect, test } from 'bun:test';
import { PLAYER } from '../src/game/config';
import { Player, type MovementIntent } from '../src/player/player';
import { raycast } from '../src/player/raycast';
import { Block } from '../src/world/blocks';
import { functionWorld, simulate } from './helpers';

const idle: MovementIntent = { forward: 0, strafe: 0, jump: false, descend: false, sprint: false };
const intent = (patch: Partial<MovementIntent>): MovementIntent => ({ ...idle, ...patch });

/** Stone below y = 10, with an optional extra feature. */
const floor = (extra: (x: number, y: number, z: number) => number = () => Block.Air) => (x: number, y: number, z: number): number =>
  y <= 10 ? Block.Stone : extra(x, y, z);

describe('player physics', () => {
  test('falls under gravity and lands on the ground', () => {
    const world = functionWorld(floor());
    const player = new Player();
    player.placeAt(8.5, 20, 8.5, 0, 0);
    simulate(3, (dt) => player.update(dt, idle, world));
    expect(player.onGround).toBe(true);
    expect(player.y).toBeCloseTo(11, 2);
    expect(Math.abs(player.vy)).toBeLessThan(0.01);
  });

  test('does not move until the chunk under the player is loaded', () => {
    const world = functionWorld(floor());
    const player = new Player();
    player.placeAt(5000.5, 20, 5000.5, 0, 0);
    simulate(1, (dt) => player.update(dt, idle, world));
    expect(player.y).toBe(20);
  });

  test('walks forward in the facing direction', () => {
    const world = functionWorld(floor());
    const player = new Player();
    player.placeAt(8.5, 11, 8.5, 0, 0);
    // Yaw 0 faces -z. The first moments are spent accelerating, so the
    // distance covered is a little under one second at full walking speed.
    simulate(1, (dt) => player.update(dt, intent({ forward: 1 }), world));
    expect(8.5 - player.z).toBeGreaterThan(PLAYER.walkSpeed * 0.8);
    expect(8.5 - player.z).toBeLessThanOrEqual(PLAYER.walkSpeed);
    expect(player.x).toBeCloseTo(8.5, 5);
    // Facing +x (yaw = -90 degrees), strafing right of that is +z.
    player.placeAt(8.5, 11, 8.5, -Math.PI / 2, 0);
    simulate(1, (dt) => player.update(dt, intent({ strafe: 1 }), world));
    expect(player.z - 8.5).toBeGreaterThan(PLAYER.walkSpeed * 0.8);
    expect(player.z - 8.5).toBeLessThanOrEqual(PLAYER.walkSpeed);
  });

  test('sprinting is faster than walking', () => {
    const world = functionWorld(floor());
    const walk = new Player();
    const sprint = new Player();
    walk.placeAt(8.5, 11, 30.5, 0, 0);
    sprint.placeAt(8.5, 11, 30.5, 0, 0);
    simulate(1, (dt) => {
      walk.update(dt, intent({ forward: 1 }), world);
      sprint.update(dt, intent({ forward: 1, sprint: true }), world);
    });
    expect(30.5 - sprint.z).toBeGreaterThan(30.5 - walk.z + 1.5);
  });

  test('is stopped by a wall', () => {
    // A two-block-high wall across z = 5.
    const world = functionWorld(floor((_x, y, z) => (z === 5 && y <= 12 ? Block.Stone : Block.Air)));
    const player = new Player();
    player.placeAt(8.5, 11, 8.5, 0, 0);
    simulate(2, (dt) => player.update(dt, intent({ forward: 1 }), world));
    expect(player.z).toBeCloseTo(6 + PLAYER.halfWidth, 2);
    expect(player.onGround).toBe(true);
  });

  test('jumps about 1.3 blocks and lands again', () => {
    const world = functionWorld(floor());
    const player = new Player();
    player.placeAt(8.5, 11, 8.5, 0, 0);
    simulate(0.2, (dt) => player.update(dt, idle, world));
    expect(player.onGround).toBe(true);
    let peak = player.y;
    let tap = 0;
    simulate(1.5, (dt) => {
      // Hold jump for a few frames, then let go: one clean arc.
      if (tap === 0 && player.onGround) tap = 1;
      else if (tap > 0) tap++;
      player.update(dt, intent({ jump: tap > 0 && tap <= 3 }), world);
      peak = Math.max(peak, player.y);
    });
    expect(peak - 11).toBeGreaterThan(1.15);
    expect(peak - 11).toBeLessThan(1.5);
    expect(player.onGround).toBe(true);
    expect(player.y).toBeCloseTo(11, 2);
  });

  test('can jump up a one-block step but not a two-block wall', () => {
    const stepUp = (_x: number, y: number, z: number): number => (z <= 6 && y === 11 ? Block.Stone : Block.Air);
    const world = functionWorld(floor(stepUp));
    const player = new Player();
    player.placeAt(8.5, 11, 8.5, 0, 0);
    simulate(1.5, (dt) => player.update(dt, intent({ forward: 1, jump: true }), world));
    simulate(0.6, (dt) => player.update(dt, intent({ forward: 1 }), world));
    expect(player.y).toBeCloseTo(12, 2);
    expect(player.z).toBeLessThan(6);
    expect(player.onGround).toBe(true);
  });

  test('flight ignores gravity and moves vertically on demand', () => {
    const world = functionWorld(floor());
    const player = new Player();
    player.placeAt(8.5, 30, 8.5, 0, 0);
    player.flying = true;
    simulate(1, (dt) => player.update(dt, idle, world));
    expect(player.y).toBeCloseTo(30, 5);
    simulate(1, (dt) => player.update(dt, intent({ jump: true }), world));
    expect(player.y).toBeGreaterThan(36);
    simulate(0.5, (dt) => player.update(dt, intent({ descend: true }), world));
    expect(player.vy).toBeLessThan(0);
  });

  test('swims: sinks slowly in water and rises while jump is held', () => {
    const pool = (_x: number, y: number, _z: number): number => (y >= 11 && y <= 14 ? Block.Water : Block.Air);
    const world = functionWorld(floor(pool));
    const player = new Player();
    player.placeAt(8.5, 11, 8.5, 0, 0);
    player.inWater = false;
    let lowest = player.y;
    simulate(2, (dt) => {
      player.update(dt, idle, world);
      lowest = Math.min(lowest, player.y);
    });
    expect(player.inWater).toBe(true);
    expect(lowest).toBeCloseTo(11, 1);
    simulate(2, (dt) => player.update(dt, intent({ jump: true }), world));
    // Treading water keeps the head above the surface (water ends at y = 15).
    expect(player.y).toBeGreaterThan(13.5);
    expect(player.y).toBeLessThan(15);
  });

  test('intersectsBlock reports overlap with the body box', () => {
    const player = new Player();
    player.placeAt(8.5, 11.001, 8.5, 0, 0);
    expect(player.intersectsBlock(8, 11, 8)).toBe(true);
    expect(player.intersectsBlock(8, 12, 8)).toBe(true);
    expect(player.intersectsBlock(8, 10, 8)).toBe(false);
    expect(player.intersectsBlock(9, 11, 8)).toBe(false);
    expect(player.intersectsBlock(8, 11, 9)).toBe(false);
  });
});

describe('voxel ray casting', () => {
  const world = functionWorld(
    floor((x, y, z) => (x === 8 && z === 4 && y === 11 ? Block.Brick : x === 8 && z === 5 && y === 11 ? Block.Water : Block.Air)),
  );

  test('finds the block and the face the ray entered through', () => {
    // The floor's top face is at y = 11.
    const down = raycast(world, 8.5, 13.62, 8.5, 0, -1, 0, 6);
    expect(down).toMatchObject({ x: 8, y: 10, z: 8, nx: 0, ny: 1, nz: 0, block: Block.Stone });
    expect(down?.distance).toBeCloseTo(2.62, 5);

    const forward = raycast(world, 8.5, 11.5, 8.5, 0, 0, -1, 6);
    expect(forward).toMatchObject({ x: 8, y: 11, z: 4, nx: 0, ny: 0, nz: 1, block: Block.Brick });
  });

  test('passes through water and air', () => {
    // Straight down through the water block onto the stone below it.
    const hit = raycast(world, 8.5, 13.5, 5.5, 0, -1, 0, 6);
    expect(hit).toMatchObject({ x: 8, y: 10, z: 5, block: Block.Stone });
  });

  test('respects the reach limit', () => {
    expect(raycast(world, 8.5, 11.5, 8.5, 0, 0, -1, 3)).toBeNull();
    expect(raycast(world, 8.5, 20, 8.5, 0, 1, 0, 6)).toBeNull();
  });

  test('diagonal rays step through the cells they actually cross', () => {
    const diagonal = raycast(world, 6.5, 11.5, 6.5, Math.SQRT1_2, 0, -Math.SQRT1_2, 6);
    expect(diagonal).toMatchObject({ x: 8, y: 11, z: 4 });
  });
});
