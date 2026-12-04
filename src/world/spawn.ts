/**
 * Spawn selection.
 *
 * Rather than dropping the player at the world origin, the game scores a
 * handful of candidate spots and facing directions and picks the one with the
 * most to look at: some water, high ground in the distance, a few trees, and
 * nothing blocking the foreground. The result only depends on the seed, so a
 * seed always starts the player in the same place with the same view.
 */
import { PLAYER, SEA_LEVEL } from '../game/config';
import { Biome, type Column, type TerrainGenerator } from './terrain';

export interface SpawnPoint {
  /** Feet position. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Heading in radians; 0 looks towards -z, positive turns left. */
  readonly yaw: number;
  readonly pitch: number;
}

/** Score terms for one (position, heading) pair. Higher is better. */
export interface ViewScore {
  total: number;
  /** Share of the view that is water, best around a third. */
  water: number;
  /** High ground in the distance. */
  relief: number;
  /** Trees in view. */
  trees: number;
  /** Foreground that falls away below the player. */
  drop: number;
  /** Terrain rising above eye level right in front. */
  blocked: number;
  /** Cave mouths close to the player. */
  pitted: number;
  /** Tree trunks close to the line of sight. */
  obstructed: number;
}

/** Distances (blocks) and fan angles (radians) sampled in front of the player. */
const DISTANCES = [5, 9, 14, 20, 28, 38, 50, 64, 80, 98];
const ANGLES = [-0.6, -0.3, 0, 0.3, 0.6];
const RING_STEP = 12;
const RINGS = 10;
const HEADINGS = 16;

/** Penalty for a count of unwanted samples; zero stays a plain zero, not -0. */
const penalty = (count: number, weight: number): number => (count === 0 ? 0 : -weight * count);

export function scoreView(terrain: TerrainGenerator, x: number, z: number, height: number, yaw: number): ViewScore {
  const forwardX = -Math.sin(yaw);
  const forwardZ = -Math.cos(yaw);
  const eye = height + PLAYER.eyeHeight;
  let water = 0;
  let samples = 0;
  let highest = 0;
  let trees = 0;
  let blocked = 0;
  let drop = 0;
  let pitted = 0;
  let obstructed = 0;
  for (const distance of DISTANCES) {
    for (const angle of ANGLES) {
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const px = Math.round(x + (forwardX * cos - forwardZ * sin) * distance);
      const pz = Math.round(z + (forwardX * sin + forwardZ * cos) * distance);
      const h = terrain.heightAt(px, pz);
      samples++;
      if (h < SEA_LEVEL) water++;
      if (h > highest) highest = h;
      if (distance <= 14 && h > eye + 1) blocked++;
      if (distance <= 28 && h < height - 2) drop++;
      // Cave mouths are fine in the distance, but not right under the camera.
      if (distance <= 28 && (terrain.isCarved(px, h, pz, false) || terrain.isCarved(px, h - 1, pz, false))) pitted++;
      // A trunk close to the line of sight fills the frame with bark; further
      // out, trees are what makes the view interesting.
      if (terrain.hasTreeNear(px, pz, 2)) {
        if (distance <= 20) obstructed++;
        else trees++;
      }
    }
  }
  const waterFraction = water / samples;
  const score: ViewScore = {
    // About a third of the view should be water: enough to read as a coast.
    water: 8 * Math.max(0, 1 - Math.abs(waterFraction - 0.3) / 0.3),
    // High ground in the distance gives the horizon some depth.
    relief: Math.min(6, Math.max(0, (highest - (SEA_LEVEL + 14)) / 5)),
    trees: Math.min(4, trees * 0.2),
    drop: Math.min(3, drop * 0.3),
    blocked: penalty(blocked, 1.5),
    pitted: penalty(pitted, 0.6),
    obstructed: penalty(obstructed, 0.9),
    total: 0,
  };
  score.total = score.water + score.relief + score.trees + score.drop + score.blocked + score.pitted + score.obstructed;
  return score;
}

export function findSpawn(terrain: TerrainGenerator): SpawnPoint {
  const col: Column = { height: 0, biome: Biome.Ocean };
  const grassy: readonly Biome[] = [Biome.Meadow, Biome.Forest, Biome.MapleGrove, Biome.Taiga];
  let best: SpawnPoint | null = null;
  let bestScore = -Infinity;

  for (let ring = 0; ring <= RINGS; ring++) {
    const radius = ring * RING_STEP;
    const count = ring === 0 ? 1 : Math.round((2 * Math.PI * radius) / RING_STEP);
    for (let i = 0; i < count; i++) {
      // A golden-angle offset per ring keeps candidates from lining up radially.
      const angle = (i / count) * Math.PI * 2 + ring * 0.618;
      const x = Math.round(Math.cos(angle) * radius);
      const z = Math.round(Math.sin(angle) * radius);
      terrain.column(x, z, col);
      const h = col.height;
      if (h < SEA_LEVEL + 2 || h > SEA_LEVEL + 14) continue;
      if (!grassy.includes(col.biome)) continue;
      if (terrain.isCarved(x, h, z, false)) continue;
      // Stand on intact ground: no cave mouth within a few blocks.
      let pitted = false;
      for (let dz = -3; dz <= 3 && !pitted; dz++) {
        for (let dx = -3; dx <= 3; dx++) {
          if (terrain.isCarved(x + dx, h, z + dz, false) || terrain.isCarved(x + dx, h - 1, z + dz, false)) {
            pitted = true;
            break;
          }
        }
      }
      if (pitted || terrain.hasTreeNear(x, z, 3)) continue;

      for (let k = 0; k < HEADINGS; k++) {
        const yaw = (k / HEADINGS) * Math.PI * 2;
        const score = scoreView(terrain, x, z, h, yaw).total;
        if (score > bestScore) {
          bestScore = score;
          best = { x: x + 0.5, y: h + 1, z: z + 0.5, yaw, pitch: -0.1 };
        }
      }
    }
  }

  if (best) return best;
  // Extremely unlikely (would need no grassy land near the origin): stand on
  // whatever is there, or on the surface of the sea.
  const h = Math.max(terrain.heightAt(0, 0), SEA_LEVEL - 1);
  return { x: 0.5, y: h + 1, z: 0.5, yaw: 0, pitch: -0.1 };
}
