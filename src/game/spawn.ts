import { EYE_HEIGHT, SEA_LEVEL, SUN_AZIMUTH } from './constants';
import { raycastVoxel } from './raycast';
import {
  columnInfo,
  surfaceIntact,
  treeInCell,
  type BiomeId,
  type TreeSpec,
} from './terrain';
import { World } from './world';

const SPAWN_PITCH = -0.13;
const YAW_STEPS = 32;
const SIGHT_DISTANCE = 56;
/** Available sight lines kept clear for the spawn vista. */
const VIEW_ANGLES: ReadonlyArray<readonly [number, number]> = [
  [0, 2.2],
  [-0.18, 1.4],
  [0.18, 1.4],
  [-0.38, 0.8],
  [0.38, 0.8],
  [-0.58, 0.4],
  [0.58, 0.4],
];
const SUN_LENGTH = Math.hypot(SUN_AZIMUTH.x, SUN_AZIMUTH.z);
const SUN = { x: SUN_AZIMUTH.x / SUN_LENGTH, z: SUN_AZIMUTH.z / SUN_LENGTH };
/** Horizontal half-angle of the 78° vertical FOV at 16:10, in radians. */
const SUN_VISIBLE_LIMIT = 0.66;

export interface ScenicSpawn {
  readonly x: number;
  readonly z: number;
  readonly y: number;
  readonly yaw: number;
  readonly pitch: number;
  readonly biome: BiomeId;
  /** Unit forward vector matching yaw (XZ plane). */
  readonly forwardX: number;
  readonly forwardZ: number;
  readonly cameraPivotY: number;
}

interface ScoredSpot {
  readonly x: number;
  readonly z: number;
  readonly score: number;
  readonly surface: number;
  readonly yaw: number;
  readonly biome: BiomeId;
}

function nearbyTrees(seed: number): TreeSpec[] {
  const trees: TreeSpec[] = [];
  for (let gz = -16; gz <= 16; gz++) {
    for (let gx = -16; gx <= 16; gx++) {
      const tree = treeInCell(seed, gx, gz);
      if (tree && tree.x >= -72 && tree.x <= 104 && tree.z >= -80 && tree.z <= 64) {
        trees.push(tree);
      }
    }
  }
  return trees;
}

/**
 * Picks the opening viewpoint deterministically from the seed.
 *
 * The ideal postcard is a bare alpine summit overlooking the bay: high enough
 * to see over the woodland canopy, with open sky for clouds, the low sun in
 * frame, forested slopes below and water plus a far shore beyond. Candidates
 * are validated against the real voxel data (feet and eye cells must be air,
 * and the centre sight line must be unobstructed) so the player never starts
 * inside a tree or facing a wall.
 */
export function findScenicSpawn(seed: number): ScenicSpawn {
  const world = new World(seed);
  const trees = nearbyTrees(seed);
  const candidates: ScoredSpot[] = [];

  for (let gz = -72; gz <= 48; gz += 2) {
    for (let gx = -40; gx <= 96; gx += 2) {
      const info = columnInfo(seed, gx, gz);
      if (info.biome !== 'highlands') continue;
      if (info.surface < SEA_LEVEL + 12 || info.surface > SEA_LEVEL + 31) continue;
      if (!surfaceIntact(seed, gx, gz, info)) continue;

      const feetY = info.surface + 1;
      if ([0, 1, 2, 3].some((dy) => world.getBlock(gx, feetY + dy, gz) !== 0)) continue;
      const eye = { x: gx + 0.5, y: feetY + EYE_HEIGHT, z: gz + 0.5 };

      for (let i = 0; i < YAW_STEPS; i++) {
        const yaw = -Math.PI + (i / YAW_STEPS) * Math.PI * 2;
        const fx = -Math.sin(yaw);
        const fz = -Math.cos(yaw);
        const cosPitch = Math.cos(SPAWN_PITCH);
        const blocked = raycastVoxel(
          world,
          eye,
          { x: fx * cosPitch, y: Math.sin(SPAWN_PITCH), z: fz * cosPitch },
          SIGHT_DISTANCE,
          { skipLiquid: true, skipPlants: true },
        );
        if (blocked) continue;

        let water = 0;
        let waterNear = 0;
        let forest = 0;
        for (const [angleOffset, weight] of VIEW_ANGLES) {
          const angle = yaw + angleOffset;
          const sx = -Math.sin(angle);
          const sz = -Math.cos(angle);
          for (let d = 20; d <= 88; d += 4) {
            const si = columnInfo(
              seed,
              Math.round(gx + 0.5 + sx * d),
              Math.round(gz + 0.5 + sz * d),
            );
            if (si.surface < SEA_LEVEL) {
              water += weight;
              if (d <= 60) waterNear += weight;
            } else if (si.biome === 'woodland' || si.biome === 'meadow') {
              forest += weight * Math.max(0.2, 1 - (d - 20) / 90);
            }
          }
        }

        // Avoid low cliffs or foliage crowding the camera at arm's reach.
        let clutter = 0;
        for (const angleOffset of [-0.3, -0.15, 0, 0.15, 0.3]) {
          const angle = yaw + angleOffset;
          const sx = -Math.sin(angle);
          const sz = -Math.cos(angle);
          for (let d = 2; d <= 16; d += 2) {
            const ci = columnInfo(
              seed,
              Math.round(gx + 0.5 + sx * d),
              Math.round(gz + 0.5 + sz * d),
            );
            if (ci.surface + 1 > eye.y - 0.5 && d <= 6) clutter++;
          }
        }

        // Trees framing the left and right thirds of the composition.
        let flank = 0;
        for (const tree of trees) {
          const tx = tree.x + 0.5 - eye.x;
          const tz = tree.z + 0.5 - eye.z;
          const dist = Math.hypot(tx, tz);
          if (dist <= 5 || dist >= 30 || tree.topY <= eye.y - 8) continue;
          const along = tx * fx + tz * fz;
          if (along < 1) continue;
          const lateral = Math.abs(tx * Math.cos(yaw) - tz * Math.sin(yaw));
          const flankAngle = Math.atan2(lateral, along);
          if (flankAngle > 0.22 && flankAngle < 0.75) flank++;
        }

        const sunAlign = fx * SUN.x + fz * SUN.z;
        const sunInFrame =
          Math.acos(Math.max(-1, Math.min(1, sunAlign))) < SUN_VISIBLE_LIMIT ? 1 : 0;
        const elevation = info.surface - SEA_LEVEL;
        const score =
          water * 0.25 +
          waterNear * 0.25 +
          forest * 0.2 +
          Math.min(flank, 6) * 1.2 +
          sunAlign * 8 +
          sunInFrame * 15.4 +
          elevation * 3.2 -
          Math.hypot(gx, gz) * 0.05 -
          clutter * 0.8;

        candidates.push({
          x: gx,
          z: gz,
          score,
          surface: info.surface,
          yaw,
          biome: info.biome,
        });
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0] ?? fallbackSpot(seed);

  return {
    x: best.x,
    z: best.z,
    y: best.surface + 1,
    yaw: best.yaw,
    pitch: SPAWN_PITCH,
    biome: best.biome,
    forwardX: -Math.sin(best.yaw),
    forwardZ: -Math.cos(best.yaw),
    cameraPivotY: best.surface + 1 + EYE_HEIGHT + 1.5,
  };
}

function fallbackSpot(seed: number): ScoredSpot {
  // Extremely defensive: every seed should find a highland candidate, but if
  // the terrain rules change, start safely at the origin's surface.
  const info = columnInfo(seed, 0, 0);
  return { x: 0, z: 0, score: 0, surface: info.surface, yaw: 0, biome: info.biome };
}
