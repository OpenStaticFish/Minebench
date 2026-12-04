import { describe, expect, test } from 'bun:test';
import { SimplexNoise, fbm2, hash2D, hashString, mulberry32 } from '../src/world/noise';

describe('noise', () => {
  test('hashString is stable and seed dependent', () => {
    expect(hashString('loamlight')).toBe(hashString('loamlight'));
    expect(hashString('loamlight')).not.toBe(hashString('loamligh'));
  });

  test('mulberry32 stays in [0, 1) and repeats for a seed', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    for (let i = 0; i < 100; i++) {
      const value = a();
      expect(value).toBe(b());
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  test('hash2D is a stable function of the lattice point', () => {
    expect(hash2D(3, -7, 11)).toBe(hash2D(3, -7, 11));
    expect(hash2D(3, -7, 11)).not.toBe(hash2D(-7, 3, 11));
  });

  test('simplex noise is deterministic per seed and bounded', () => {
    const a = new SimplexNoise(7);
    const b = new SimplexNoise(7);
    const c = new SimplexNoise(8);
    let differs = false;
    for (let i = 0; i < 500; i++) {
      const x = i * 0.37 - 40;
      const z = i * 0.11 + 3;
      const v2 = a.noise2D(x, z);
      const v3 = a.noise3D(x, z * 0.5, x * 0.25);
      expect(v2).toBe(b.noise2D(x, z));
      expect(v3).toBe(b.noise3D(x, z * 0.5, x * 0.25));
      expect(Math.abs(v2)).toBeLessThanOrEqual(1.05);
      expect(Math.abs(v3)).toBeLessThanOrEqual(1.05);
      if (v2 !== c.noise2D(x, z)) differs = true;
    }
    expect(differs).toBe(true);
  });

  test('fbm2 normalises the octave sum', () => {
    const noise = new SimplexNoise(3);
    let sum = 0;
    for (let i = 0; i < 2000; i++) {
      const v = fbm2(noise, i * 0.9, i * 0.37, 4);
      expect(Math.abs(v)).toBeLessThanOrEqual(1.05);
      sum += v;
    }
    // A mean near zero means no octave dominates through a DC offset.
    expect(Math.abs(sum / 2000)).toBeLessThan(0.15);
  });
});
