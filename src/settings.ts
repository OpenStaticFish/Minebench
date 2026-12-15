import {
  DEFAULT_SETTINGS as ENGINE_DEFAULTS,
  MAX_VIEW_DISTANCE,
  MIN_VIEW_DISTANCE,
} from './game/constants';

export interface Settings {
  viewDistance: number;
  sensitivity: number;
  fov: number;
  sound: boolean;
}

export const SETTINGS_STORAGE_KEY = 'lumenvale.settings.v1';

export const DEFAULT_SETTINGS: Settings = { ...ENGINE_DEFAULTS };

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function sanitizeSettings(input: Partial<Settings> | null | undefined): Settings {
  const raw = input ?? {};
  return {
    viewDistance: clamp(
      Math.round(
        Number.isFinite(raw.viewDistance)
          ? (raw.viewDistance as number)
          : DEFAULT_SETTINGS.viewDistance,
      ),
      MIN_VIEW_DISTANCE,
      MAX_VIEW_DISTANCE,
    ),
    sensitivity: clamp(
      Number.isFinite(raw.sensitivity) ? (raw.sensitivity as number) : DEFAULT_SETTINGS.sensitivity,
      0.25,
      2.5,
    ),
    fov: clamp(
      Math.round(Number.isFinite(raw.fov) ? (raw.fov as number) : DEFAULT_SETTINGS.fov),
      65,
      100,
    ),
    sound: typeof raw.sound === 'boolean' ? raw.sound : DEFAULT_SETTINGS.sound,
  };
}

export function loadSettings(): Settings {
  try {
    const stored = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!stored) return { ...DEFAULT_SETTINGS };
    const parsed: unknown = JSON.parse(stored);
    if (parsed && typeof parsed === 'object') {
      return sanitizeSettings(parsed as Partial<Settings>);
    }
  } catch {
    // Private mode / disabled storage: fall back to defaults.
  }
  return { ...DEFAULT_SETTINGS };
}

export function saveSettings(settings: Settings): void {
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota/security errors; settings still apply this session.
  }
}
