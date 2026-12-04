/**
 * Player settings, persisted in localStorage. Every change is applied to the
 * running game immediately and broadcast to listeners.
 */
import { SETTINGS_LIMITS } from './config';

export interface Settings {
  /** Chunk radius that is generated and rendered. */
  viewDistance: number;
  /** Multiplier on mouse-look speed. */
  sensitivity: number;
  /** Vertical field of view in degrees. */
  fov: number;
  invertY: boolean;
  clouds: boolean;
  /** Show the FPS / draw-call readout in the HUD. */
  stats: boolean;
  sound: boolean;
}

const STORAGE_KEY = 'loamlight.settings.v1';

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Coerce arbitrary stored data into valid settings, falling back per field. */
function sanitize(raw: unknown): Settings {
  const source = (typeof raw === 'object' && raw !== null ? raw : {}) as Partial<Record<keyof Settings, unknown>>;
  const number = (key: 'viewDistance' | 'sensitivity' | 'fov'): number => {
    const { min, max, default: fallback } = SETTINGS_LIMITS[key];
    return isFiniteNumber(source[key]) ? clamp(source[key], min, max) : fallback;
  };
  const bool = (key: 'invertY' | 'clouds' | 'stats' | 'sound', fallback: boolean): boolean =>
    typeof source[key] === 'boolean' ? source[key] : fallback;
  return {
    viewDistance: Math.round(number('viewDistance')),
    sensitivity: number('sensitivity'),
    fov: number('fov'),
    invertY: bool('invertY', false),
    clouds: bool('clouds', true),
    stats: bool('stats', false),
    sound: bool('sound', true),
  };
}

export const DEFAULT_SETTINGS: Settings = sanitize({});

export class SettingsStore {
  private current: Settings;
  private readonly listeners = new Set<(settings: Settings) => void>();

  constructor() {
    let stored: unknown = null;
    try {
      const json = localStorage.getItem(STORAGE_KEY);
      if (json) stored = JSON.parse(json);
    } catch {
      // Storage can be unavailable (private mode, blocked cookies); defaults are fine.
    }
    this.current = sanitize(stored);
  }

  get(): Settings {
    return this.current;
  }

  update(patch: Partial<Settings>): void {
    this.current = sanitize({ ...this.current, ...patch });
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.current));
    } catch {
      // Not being able to persist a preference is not worth interrupting play.
    }
    for (const listener of this.listeners) listener(this.current);
  }

  reset(): void {
    this.update(DEFAULT_SETTINGS);
  }

  /** Subscribe to changes; returns an unsubscribe function. */
  subscribe(listener: (settings: Settings) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
