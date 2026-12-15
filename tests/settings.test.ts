import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import {
  DEFAULT_SETTINGS as ENGINE_DEFAULTS,
  MAX_VIEW_DISTANCE,
  MIN_VIEW_DISTANCE,
} from '../src/game/constants';
import {
  DEFAULT_SETTINGS,
  SETTINGS_STORAGE_KEY,
  loadSettings,
  sanitizeSettings,
  saveSettings,
} from '../src/settings';

class MemoryStorage {
  private data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
  clear(): void {
    this.data.clear();
  }
  key(index: number): string | null {
    return Array.from(this.data.keys())[index] ?? null;
  }
  get length(): number {
    return this.data.size;
  }
}

const globalWithWindow = globalThis as { window?: unknown };
const originalWindow = globalWithWindow.window;
let storage: MemoryStorage;

beforeEach(() => {
  storage = new MemoryStorage();
  globalWithWindow.window = { localStorage: storage };
});

afterEach(() => {
  if (originalWindow === undefined) delete globalWithWindow.window;
  else globalWithWindow.window = originalWindow;
});

describe('settings sanitisation', () => {
  test('defaults match the engine constants', () => {
    expect(DEFAULT_SETTINGS).toEqual(ENGINE_DEFAULTS);
    expect(DEFAULT_SETTINGS.viewDistance).toBe(6);
    expect(sanitizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeSettings({})).toEqual(DEFAULT_SETTINGS);
  });

  test('clamps and rounds out-of-range values', () => {
    expect(sanitizeSettings({ viewDistance: 1 }).viewDistance).toBe(MIN_VIEW_DISTANCE);
    expect(sanitizeSettings({ viewDistance: 99 }).viewDistance).toBe(MAX_VIEW_DISTANCE);
    expect(sanitizeSettings({ viewDistance: 5.6 }).viewDistance).toBe(6);
    expect(sanitizeSettings({ sensitivity: 0 }).sensitivity).toBe(0.25);
    expect(sanitizeSettings({ sensitivity: 10 }).sensitivity).toBe(2.5);
    expect(sanitizeSettings({ sensitivity: 1.5 }).sensitivity).toBe(1.5);
    expect(sanitizeSettings({ fov: 10 }).fov).toBe(65);
    expect(sanitizeSettings({ fov: 300 }).fov).toBe(100);
    expect(sanitizeSettings({ fov: 80.4 }).fov).toBe(80);
  });

  test('replaces invalid or wrongly typed fields with defaults', () => {
    const sanitized = sanitizeSettings({
      viewDistance: Number.NaN,
      sensitivity: Number.POSITIVE_INFINITY,
      fov: 'wide' as unknown as number,
      sound: 'yes' as unknown as boolean,
    });
    expect(sanitized).toEqual(DEFAULT_SETTINGS);
  });

  test('preserves valid custom values', () => {
    const custom = { viewDistance: 4, sensitivity: 1.75, fov: 90, sound: false };
    expect(sanitizeSettings(custom)).toEqual(custom);
  });
});

describe('settings persistence', () => {
  test('saves and loads through localStorage under the versioned key', () => {
    const custom = { viewDistance: 7, sensitivity: 0.5, fov: 72, sound: false };
    saveSettings(custom);
    expect(storage.getItem(SETTINGS_STORAGE_KEY)).toBe(JSON.stringify(custom));
    expect(loadSettings()).toEqual(custom);
  });

  test('falls back to defaults when storage is empty, corrupt or invalid', () => {
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);

    storage.setItem(SETTINGS_STORAGE_KEY, '{not valid json');
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);

    storage.setItem(SETTINGS_STORAGE_KEY, '"a string"');
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);

    storage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({ viewDistance: 100, sound: false }));
    expect(loadSettings()).toEqual({
      viewDistance: MAX_VIEW_DISTANCE,
      sensitivity: DEFAULT_SETTINGS.sensitivity,
      fov: DEFAULT_SETTINGS.fov,
      sound: false,
    });
  });

  test('does not throw when storage rejects access', () => {
    const broken = {
      getItem(): string | null {
        throw new Error('denied');
      },
      setItem(): void {
        throw new Error('quota');
      },
    };
    globalWithWindow.window = { localStorage: broken };
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
    expect(() => saveSettings(DEFAULT_SETTINGS)).not.toThrow();
  });
});
