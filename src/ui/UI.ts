/**
 * DOM overlay: main menu, pause menu, controls and settings panels, block
 * palette, HUD, hotbar and toasts.
 *
 * The UI owns no game state. It renders what it is told to and reports user
 * intent through callbacks, which keeps the game rules out of the DOM code.
 */
import type { BlockIcons } from '../render/icons';
import { SETTINGS_LIMITS } from '../game/config';
import type { Settings, SettingsStore } from '../game/settings';
import { HOTBAR_SLOTS, PLACEABLE_BLOCKS, blockName, type BlockId } from '../world/blocks';

export type ScreenState = 'menu' | 'playing' | 'paused' | 'palette';
export type PanelKind = 'controls' | 'settings';
export type PlayerMode = 'walking' | 'flying' | 'swimming';

export interface UICallbacks {
  onPlay(): void;
  onResume(): void;
  onQuit(): void;
  onResetWorld(): void;
  onNewWorld(seed: string): void;
  onSettingsChange(patch: Partial<Settings>): void;
  onSettingsReset(): void;
  onScreenshot(): void;
  onSelectSlot(index: number): void;
  onPalettePick(id: BlockId): void;
}

const TEMPLATE = /* html */ `
<div class="hud" id="hud" hidden>
  <div class="hud-tl">
    <div class="pill" id="hud-mode"><span class="pill-icon" aria-hidden="true"></span><span id="hud-mode-text">Walking</span></div>
    <div class="hud-coords" id="hud-coords" aria-label="Player position">0 0 0</div>
  </div>
  <pre class="hud-stats" id="hud-stats" hidden></pre>
  <div class="hud-hints" id="hud-hints">
    <span><kbd>WASD</kbd> move</span>
    <span><kbd>Space</kbd> jump</span>
    <span><kbd>F</kbd> fly</span>
    <span><kbd>E</kbd> blocks</span>
    <span><kbd>P</kbd> screenshot</span>
    <span><kbd>Esc</kbd> menu</span>
  </div>
  <div class="crosshair" aria-hidden="true"></div>
  <div class="hotbar-wrap">
    <div class="hotbar-name" id="hotbar-name" aria-live="polite"></div>
    <div class="hotbar" id="hotbar" role="listbox" aria-label="Block hotbar"></div>
  </div>
  <div class="water-tint" aria-hidden="true"></div>
</div>

<div class="screen menu" id="menu">
  <div class="menu-col">
    <div class="brand">
      <svg class="brand-mark" viewBox="0 0 64 64" aria-hidden="true">
        <polygon points="32,6 60,20 32,34 4,20" fill="#7cc257"/>
        <polygon points="4,20 32,34 32,62 4,48" fill="#85583a"/>
        <polygon points="60,20 32,34 32,62 60,48" fill="#5f3f29"/>
        <polygon points="32,13 45,20 32,27 19,20" fill="#ffd27a"/>
      </svg>
      <div>
        <h1 class="brand-name">Loamlight</h1>
        <p class="brand-tag">A small voxel sandbox. Dig in, build up, fly over.</p>
      </div>
    </div>
    <nav class="menu-actions" aria-label="Main menu">
      <button class="btn btn-primary" id="btn-play" type="button" disabled>
        <span class="btn-label" id="play-label">Play</span>
        <span class="btn-sub" id="play-progress">Growing terrain…</span>
      </button>
      <button class="btn" id="btn-controls" type="button">Controls</button>
      <button class="btn" id="btn-settings" type="button">Settings</button>
    </nav>
    <form class="seed-row" id="seed-form">
      <label for="seed-input">World seed</label>
      <div class="seed-controls">
        <input id="seed-input" type="text" maxlength="32" spellcheck="false" autocomplete="off" />
        <button class="btn btn-small" id="btn-new-world" type="submit">New world</button>
      </div>
    </form>
  </div>
  <p class="menu-foot">Prototype build · art generated in code · WebGL 2</p>
</div>

<div class="screen overlay" id="pause" hidden>
  <div class="panel-box" role="dialog" aria-modal="true" aria-labelledby="pause-title">
    <h2 class="panel-title" id="pause-title">Paused</h2>
    <p class="panel-note" id="pause-hint" role="alert" hidden></p>
    <div class="menu-actions">
      <button class="btn btn-primary" id="btn-resume" type="button"><span class="btn-label">Resume</span></button>
      <button class="btn" id="btn-pause-settings" type="button">Settings</button>
      <button class="btn" id="btn-pause-controls" type="button">Controls</button>
      <button class="btn" id="btn-shot" type="button">Save screenshot</button>
      <button class="btn btn-danger" id="btn-reset" type="button">Reset world</button>
      <button class="btn" id="btn-quit" type="button">Quit to menu</button>
    </div>
    <p class="panel-foot">Your edits to this world are kept in this browser.</p>
  </div>
</div>

<div class="screen overlay" id="panel" hidden>
  <div class="panel-box" role="dialog" aria-modal="true" aria-labelledby="panel-title">
    <h2 class="panel-title" id="panel-title"></h2>
    <div id="panel-body"></div>
    <div class="panel-actions">
      <button class="btn" id="panel-close" type="button">Back</button>
    </div>
  </div>
</div>

<div class="screen overlay" id="palette" hidden>
  <div class="panel-box" role="dialog" aria-modal="true" aria-labelledby="palette-title">
    <h2 class="panel-title" id="palette-title">Blocks</h2>
    <p class="panel-note">Pick a block to put it in the selected hotbar slot.</p>
    <div class="palette-grid" id="palette-grid"></div>
    <p class="panel-foot"><kbd>E</kbd> or <kbd>Esc</kbd> to close</p>
  </div>
</div>

<div class="toasts" id="toasts" role="status" aria-live="polite"></div>
<div class="fade" id="fade" aria-hidden="true"></div>
`;

const CONTROLS_HTML = /* html */ `
<div class="controls-grid">
  <div class="ctl"><span class="keys"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></span><span>Move</span></div>
  <div class="ctl"><span class="keys"><kbd>Mouse</kbd></span><span>Look around</span></div>
  <div class="ctl"><span class="keys"><kbd>Space</kbd></span><span>Jump · swim up · fly up</span></div>
  <div class="ctl"><span class="keys"><kbd>Space</kbd><kbd>Space</kbd></span><span>Double-tap toggles flight (or press <kbd>F</kbd>)</span></div>
  <div class="ctl"><span class="keys"><kbd>Shift</kbd></span><span>Sprint on foot · fly down</span></div>
  <div class="ctl"><span class="keys"><kbd>Left click</kbd></span><span>Break block (hold to keep digging)</span></div>
  <div class="ctl"><span class="keys"><kbd>Right click</kbd></span><span>Place selected block</span></div>
  <div class="ctl"><span class="keys"><kbd>Middle click</kbd></span><span>Pick the block you are looking at</span></div>
  <div class="ctl"><span class="keys"><kbd>1</kbd>–<kbd>9</kbd><kbd>Wheel</kbd></span><span>Select hotbar slot</span></div>
  <div class="ctl"><span class="keys"><kbd>E</kbd></span><span>Open the block palette</span></div>
  <div class="ctl"><span class="keys"><kbd>P</kbd></span><span>Save a screenshot (PNG)</span></div>
  <div class="ctl"><span class="keys"><kbd>F1</kbd><kbd>F3</kbd></span><span>Hide the HUD · performance readout</span></div>
  <div class="ctl"><span class="keys"><kbd>Esc</kbd></span><span>Pause and release the mouse</span></div>
</div>
`;

function settingsHtml(): string {
  const range = (id: string, label: string, limits: { min: number; max: number; step: number }): string => `
    <div class="set-row">
      <label for="set-${id}">${label}</label>
      <input type="range" id="set-${id}" min="${limits.min}" max="${limits.max}" step="${limits.step}" />
      <output id="out-${id}" for="set-${id}"></output>
    </div>`;
  const toggle = (id: string, label: string): string => `
    <div class="set-row set-row-toggle">
      <label for="set-${id}">${label}</label>
      <input type="checkbox" id="set-${id}" />
      <span></span>
    </div>`;
  return `
    ${range('viewDistance', 'View distance', SETTINGS_LIMITS.viewDistance)}
    ${range('sensitivity', 'Mouse sensitivity', SETTINGS_LIMITS.sensitivity)}
    ${range('fov', 'Field of view', SETTINGS_LIMITS.fov)}
    ${toggle('invertY', 'Invert mouse Y')}
    ${toggle('clouds', 'Clouds')}
    ${toggle('stats', 'Performance readout')}
    ${toggle('sound', 'Sound effects')}
    <div class="panel-actions panel-actions-inline">
      <button class="btn btn-small" id="btn-settings-reset" type="button">Restore defaults</button>
    </div>`;
}

const MODE_LABELS: Record<PlayerMode, string> = { walking: 'Walking', flying: 'Flying', swimming: 'Swimming' };

export class UI {
  private readonly hud: HTMLElement;
  private readonly menu: HTMLElement;
  private readonly pause: HTMLElement;
  private readonly panel: HTMLElement;
  private readonly palette: HTMLElement;
  private readonly fadeLayer: HTMLElement;
  private readonly toasts: HTMLElement;

  private readonly playButton: HTMLButtonElement;
  private readonly playLabel: HTMLElement;
  private readonly playProgress: HTMLElement;
  private readonly seedInput: HTMLInputElement;
  private readonly resumeButton: HTMLButtonElement;
  private readonly resetButton: HTMLButtonElement;
  private readonly pauseHint: HTMLElement;
  private readonly panelTitle: HTMLElement;
  private readonly panelBody: HTMLElement;
  private readonly panelClose: HTMLButtonElement;
  private readonly hotbar: HTMLElement;
  private readonly hotbarName: HTMLElement;
  private readonly modePill: HTMLElement;
  private readonly modeText: HTMLElement;
  private readonly coords: HTMLElement;
  private readonly stats: HTMLElement;

  private panelKind: PanelKind | null = null;
  private panelOpener: HTMLElement | null = null;
  private hotbarSlots: BlockId[] = [];
  private selectedSlot = -1;
  private coordsText = '';
  private mode: PlayerMode | '' = '';
  private resetArmed = 0;

  constructor(
    root: HTMLElement,
    private readonly settings: SettingsStore,
    private readonly icons: BlockIcons,
    private readonly callbacks: UICallbacks,
  ) {
    root.innerHTML = TEMPLATE;
    const get = <T extends HTMLElement>(id: string): T => {
      const element = root.querySelector<T>(`#${id}`);
      if (!element) throw new Error(`Missing UI element #${id}`);
      return element;
    };

    this.hud = get('hud');
    this.menu = get('menu');
    this.pause = get('pause');
    this.panel = get('panel');
    this.palette = get('palette');
    this.fadeLayer = get('fade');
    this.toasts = get('toasts');
    this.playButton = get('btn-play');
    this.playLabel = get('play-label');
    this.playProgress = get('play-progress');
    this.seedInput = get('seed-input');
    this.resumeButton = get('btn-resume');
    this.resetButton = get('btn-reset');
    this.pauseHint = get('pause-hint');
    this.panelTitle = get('panel-title');
    this.panelBody = get('panel-body');
    this.panelClose = get('panel-close');
    this.hotbar = get('hotbar');
    this.hotbarName = get('hotbar-name');
    this.modePill = get('hud-mode');
    this.modeText = get('hud-mode-text');
    this.coords = get('hud-coords');
    this.stats = get('hud-stats');

    this.playButton.addEventListener('click', () => this.callbacks.onPlay());
    get('btn-controls').addEventListener('click', (e) => this.openPanel('controls', e.currentTarget as HTMLElement));
    get('btn-settings').addEventListener('click', (e) => this.openPanel('settings', e.currentTarget as HTMLElement));
    get('seed-form').addEventListener('submit', (event) => {
      event.preventDefault();
      this.callbacks.onNewWorld(this.seedInput.value.trim());
    });

    this.resumeButton.addEventListener('click', () => this.callbacks.onResume());
    get('btn-pause-settings').addEventListener('click', (e) => this.openPanel('settings', e.currentTarget as HTMLElement));
    get('btn-pause-controls').addEventListener('click', (e) => this.openPanel('controls', e.currentTarget as HTMLElement));
    get('btn-shot').addEventListener('click', () => this.callbacks.onScreenshot());
    get('btn-quit').addEventListener('click', () => this.callbacks.onQuit());
    this.resetButton.addEventListener('click', () => {
      // Two-step confirm: this erases every edit stored for the current seed.
      if (this.resetArmed !== 0) {
        window.clearTimeout(this.resetArmed);
        this.disarmReset();
        this.callbacks.onResetWorld();
        return;
      }
      this.resetButton.textContent = 'Click again to erase all edits';
      this.resetButton.classList.add('btn-armed');
      this.resetArmed = window.setTimeout(() => this.disarmReset(), 4000);
    });

    this.panelClose.addEventListener('click', () => this.closePanel());
    // Clicking the dimmed backdrop closes the panel too.
    this.panel.addEventListener('mousedown', (event) => {
      if (event.target === this.panel) this.closePanel();
    });

    this.buildHotbar();
    this.buildPalette(get('palette-grid'));

    // Keep an open settings panel in sync with changes made elsewhere.
    this.settings.subscribe(() => {
      if (this.panelKind === 'settings') this.fillSettings();
    });
  }

  // ---- screens -------------------------------------------------------------

  setScreen(state: ScreenState): void {
    this.menu.hidden = state !== 'menu';
    this.pause.hidden = state !== 'paused';
    this.palette.hidden = state !== 'palette';
    this.hud.hidden = state === 'menu';
    document.body.dataset.screen = state;

    if (state !== 'paused') this.disarmReset();
    if (state === 'paused') this.resumeButton.focus();
    else if (state === 'palette') this.palette.querySelector<HTMLElement>('button')?.focus();
    else if (state === 'playing') {
      // A focused button would otherwise react to Space / Enter mid-game.
      (document.activeElement as HTMLElement | null)?.blur();
    }
  }

  /** `null` marks the world as ready to enter. */
  setPlayProgress(progress: number | null): void {
    if (progress === null) {
      this.playButton.disabled = false;
      this.playLabel.textContent = 'Play';
      this.playProgress.textContent = 'World ready';
      return;
    }
    this.playButton.disabled = true;
    this.playLabel.textContent = 'Play';
    this.playProgress.textContent = `Growing terrain… ${Math.round(progress * 100)}%`;
  }

  setSeed(seed: string): void {
    this.seedInput.value = seed;
  }

  setPauseHint(message: string | null): void {
    this.pauseHint.hidden = !message;
    this.pauseHint.textContent = message ?? '';
  }

  fade(on: boolean): void {
    this.fadeLayer.classList.toggle('on', on);
  }

  // ---- panels --------------------------------------------------------------

  get panelOpen(): boolean {
    return this.panelKind !== null;
  }

  openPanel(kind: PanelKind, opener: HTMLElement): void {
    this.panelKind = kind;
    this.panelOpener = opener;
    this.panelTitle.textContent = kind === 'controls' ? 'Controls' : 'Settings';
    if (kind === 'controls') {
      this.panelBody.innerHTML = CONTROLS_HTML;
    } else {
      this.panelBody.innerHTML = settingsHtml();
      this.bindSettings();
      this.fillSettings();
    }
    this.panel.hidden = false;
    this.panelClose.focus();
  }

  /** Close the open panel. Returns false when none was open. */
  closePanel(): boolean {
    if (!this.panelKind) return false;
    this.panelKind = null;
    this.panel.hidden = true;
    this.panelBody.replaceChildren();
    const opener = this.panelOpener;
    this.panelOpener = null;
    // Return focus to whatever opened the panel, if it is still on screen.
    if (opener && opener.offsetParent !== null) opener.focus();
    return true;
  }

  private bindSettings(): void {
    const ranges: { key: 'viewDistance' | 'sensitivity' | 'fov'; format: (v: number) => string }[] = [
      { key: 'viewDistance', format: (v) => `${v} chunks` },
      { key: 'sensitivity', format: (v) => `${v.toFixed(2)}×` },
      { key: 'fov', format: (v) => `${v}°` },
    ];
    for (const { key, format } of ranges) {
      const input = this.panelBody.querySelector<HTMLInputElement>(`#set-${key}`);
      const output = this.panelBody.querySelector<HTMLOutputElement>(`#out-${key}`);
      input?.addEventListener('input', () => {
        const value = Number(input.value);
        if (output) output.textContent = format(value);
        this.callbacks.onSettingsChange({ [key]: value });
      });
    }
    const toggles: (keyof Settings)[] = ['invertY', 'clouds', 'stats', 'sound'];
    for (const key of toggles) {
      const input = this.panelBody.querySelector<HTMLInputElement>(`#set-${key}`);
      input?.addEventListener('change', () => this.callbacks.onSettingsChange({ [key]: input.checked }));
    }
    this.panelBody
      .querySelector('#btn-settings-reset')
      ?.addEventListener('click', () => this.callbacks.onSettingsReset());
  }

  private fillSettings(): void {
    const current = this.settings.get();
    const set = (key: keyof Settings, value: number | boolean): void => {
      const input = this.panelBody.querySelector<HTMLInputElement>(`#set-${key}`);
      if (!input) return;
      if (typeof value === 'boolean') input.checked = value;
      else input.value = String(value);
    };
    set('viewDistance', current.viewDistance);
    set('sensitivity', current.sensitivity);
    set('fov', current.fov);
    set('invertY', current.invertY);
    set('clouds', current.clouds);
    set('stats', current.stats);
    set('sound', current.sound);
    const text = (key: string, value: string): void => {
      const output = this.panelBody.querySelector<HTMLOutputElement>(`#out-${key}`);
      if (output) output.textContent = value;
    };
    text('viewDistance', `${current.viewDistance} chunks`);
    text('sensitivity', `${current.sensitivity.toFixed(2)}×`);
    text('fov', `${current.fov}°`);
  }

  // ---- HUD -----------------------------------------------------------------

  setHotbar(slots: readonly BlockId[], selected: number): void {
    if (slots.length !== HOTBAR_SLOTS) throw new Error(`Hotbar needs ${HOTBAR_SLOTS} slots`);
    const changed = slots.some((id, i) => id !== this.hotbarSlots[i]);
    if (changed) {
      this.hotbarSlots = [...slots];
      const children = this.hotbar.children;
      for (let i = 0; i < HOTBAR_SLOTS; i++) {
        const slot = children[i] as HTMLElement;
        const image = slot.querySelector('img');
        if (image) {
          image.src = this.icons.url(slots[i]);
          image.alt = blockName(slots[i]);
        }
        slot.setAttribute('aria-label', `Slot ${i + 1}: ${blockName(slots[i])}`);
      }
    }
    if (changed || selected !== this.selectedSlot) {
      this.selectedSlot = selected;
      const children = this.hotbar.children;
      for (let i = 0; i < HOTBAR_SLOTS; i++) {
        const slot = children[i] as HTMLElement;
        slot.classList.toggle('selected', i === selected);
        slot.setAttribute('aria-selected', String(i === selected));
      }
      this.hotbarName.textContent = blockName(slots[selected]);
    }
  }

  setMode(mode: PlayerMode): void {
    if (mode === this.mode) return;
    this.mode = mode;
    this.modeText.textContent = MODE_LABELS[mode];
    this.modePill.dataset.mode = mode;
  }

  setCoords(x: number, y: number, z: number): void {
    const text = `${Math.floor(x)}  ${Math.floor(y)}  ${Math.floor(z)}`;
    if (text === this.coordsText) return;
    this.coordsText = text;
    this.coords.textContent = text;
  }

  /** `null` hides the performance readout. */
  setStats(text: string | null): void {
    this.stats.hidden = text === null;
    if (text !== null) this.stats.textContent = text;
  }

  setHudVisible(visible: boolean): void {
    this.hud.classList.toggle('hud-minimal', !visible);
  }

  setUnderwater(underwater: boolean): void {
    this.hud.classList.toggle('underwater', underwater);
  }

  toast(message: string): void {
    while (this.toasts.childElementCount >= 3) this.toasts.firstElementChild?.remove();
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    this.toasts.appendChild(toast);
    window.setTimeout(() => toast.remove(), 3400);
  }

  // ---- construction helpers ------------------------------------------------

  private buildHotbar(): void {
    for (let i = 0; i < HOTBAR_SLOTS; i++) {
      const slot = document.createElement('div');
      slot.className = 'slot';
      slot.setAttribute('role', 'option');
      const number = document.createElement('span');
      number.className = 'slot-number';
      number.textContent = String(i + 1);
      const image = document.createElement('img');
      image.draggable = false;
      image.alt = '';
      slot.append(image, number);
      // Useful when the pointer is free (palette open, automation).
      slot.addEventListener('click', () => this.callbacks.onSelectSlot(i));
      this.hotbar.appendChild(slot);
    }
  }

  private buildPalette(grid: HTMLElement): void {
    for (const id of PLACEABLE_BLOCKS) {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'palette-item';
      const image = document.createElement('img');
      image.src = this.icons.url(id);
      image.alt = '';
      image.draggable = false;
      const label = document.createElement('span');
      label.textContent = blockName(id);
      item.append(image, label);
      item.addEventListener('click', () => this.callbacks.onPalettePick(id));
      grid.appendChild(item);
    }
  }

  private disarmReset(): void {
    if (this.resetArmed !== 0) window.clearTimeout(this.resetArmed);
    this.resetArmed = 0;
    this.resetButton.textContent = 'Reset world';
    this.resetButton.classList.remove('btn-armed');
  }
}

/** Stand-alone fatal error screen, used when the game cannot even start. */
export function showFatalError(root: HTMLElement, message: string): void {
  root.innerHTML = '';
  const screen = document.createElement('div');
  screen.className = 'screen overlay';
  const box = document.createElement('div');
  box.className = 'panel-box';
  box.setAttribute('role', 'alert');
  const title = document.createElement('h2');
  title.className = 'panel-title';
  title.textContent = 'Loamlight could not start';
  const text = document.createElement('p');
  text.textContent = message;
  box.append(title, text);
  screen.appendChild(box);
  root.appendChild(screen);
}
