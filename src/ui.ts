import { HOTBAR_BLOCKS, metaFor } from './game/blocks';
import type { ArtPack } from './game/textures';
import {
  DEFAULT_SETTINGS,
  saveSettings,
  sanitizeSettings,
  type Settings,
} from './settings';

export type AppState = 'menu' | 'playing' | 'paused';

export interface HudModel {
  readonly flying: boolean;
  readonly biome: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly underwater: boolean;
}

export interface PauseStatsModel {
  readonly renderedChunks: number;
  readonly loadedChunks: number;
  readonly drawCalls: number;
  readonly triangles: number;
  readonly edits: number;
}

export interface UiCallbacks {
  onPlay: () => void;
  onResume: () => void;
  onQuit: () => void;
  onCapture: () => void;
  onPause: () => void;
  onSettingsChange: (settings: Settings) => void;
  onSelectBlock: (index: number) => void;
  onDialogChange: (open: boolean) => void;
}

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing element #${id}`);
  return element as T;
}

export class GameUi {
  private readonly callbacks: UiCallbacks;
  private readonly art: ArtPack;
  settings: Settings;

  private readonly menuScreen = byId<HTMLElement>('main-menu');
  private readonly hud = byId<HTMLElement>('hud');
  private readonly pauseScreen = byId<HTMLElement>('pause-menu');
  private readonly loadingVeil = byId<HTMLElement>('loading-veil');
  private readonly loaderTitle = byId<HTMLElement>('loader-title');
  private readonly loaderMeta = byId<HTMLElement>('loader-meta');
  private readonly loaderProgress = byId<HTMLElement>('loader-progress');
  private readonly loaderBar = document.querySelector<HTMLElement>('.loader-bar');

  private readonly hotbar = byId<HTMLElement>('hotbar');
  private readonly selectedIndex = byId<HTMLElement>('selected-index');
  private readonly selectedName = byId<HTMLElement>('selected-name');
  private readonly slotButtons: HTMLButtonElement[] = [];

  private readonly modePill = byId<HTMLElement>('hud-mode-pill');
  private readonly modeText = byId<HTMLElement>('hud-mode-text');
  private readonly modeIcon = this.modePill.querySelector<HTMLElement>('.mode-icon');
  private readonly biomePill = byId<HTMLElement>('hud-biome-pill');
  private readonly coordsEl = byId<HTMLElement>('hud-coords');
  private readonly waterTint = byId<HTMLElement>('water-tint');
  private readonly pointerHint = byId<HTMLElement>('pointer-hint');
  private readonly pauseStats = byId<HTMLElement>('pause-stats');
  private readonly toastContainer = byId<HTMLElement>('toast-container');

  private readonly viewDistanceInput = byId<HTMLInputElement>('setting-view-distance');
  private readonly sensitivityInput = byId<HTMLInputElement>('setting-sensitivity');
  private readonly fovInput = byId<HTMLInputElement>('setting-fov');
  private readonly soundInput = byId<HTMLInputElement>('setting-sound');
  private readonly viewDistanceOutput = byId<HTMLOutputElement>('setting-view-distance-value');
  private readonly sensitivityOutput = byId<HTMLOutputElement>('setting-sensitivity-value');
  private readonly fovOutput = byId<HTMLOutputElement>('setting-fov-value');
  private readonly soundOutput = byId<HTMLElement>('setting-sound-value');

  private dialogOpen = false;
  private dialogOpener: HTMLElement | null = null;
  private selectedSlot = 0;
  private lastHud: HudModel | null = null;
  private loadingStartedAt = 0;

  constructor(
    art: ArtPack,
    settings: Settings,
    callbacks: UiCallbacks,
    menuInfo: { seedLabel: string; biome: string },
  ) {
    this.art = art;
    this.settings = { ...settings };
    this.callbacks = callbacks;

    byId<HTMLElement>('menu-seed-label').textContent = menuInfo.seedLabel;
    byId<HTMLElement>('menu-biome-label').textContent = menuInfo.biome;

    this.buildHotbar();
    this.bindActions();
    this.bindSettings();
    this.syncSettingsInputs();
    this.setHotbarSelection(0, false);
  }

  private buildHotbar(): void {
    HOTBAR_BLOCKS.forEach((blockId, index) => {
      const meta = metaFor(blockId);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'hotbar-slot';
      button.dataset.slot = String(index);
      button.setAttribute('aria-label', `Slot ${index + 1}: ${meta.name}`);
      button.setAttribute('aria-pressed', index === 0 ? 'true' : 'false');
      button.title = `${meta.name} — ${meta.blurb}`;

      const key = document.createElement('span');
      key.className = 'slot-key';
      key.textContent = String(index + 1);
      key.setAttribute('aria-hidden', 'true');

      const iconWrap = document.createElement('span');
      iconWrap.className = 'slot-icon';
      const icon = this.art.createBlockIcon(blockId);
      icon.setAttribute('aria-hidden', 'true');
      iconWrap.appendChild(icon);

      const pip = document.createElement('span');
      pip.className = 'slot-pip';
      pip.setAttribute('aria-hidden', 'true');

      button.append(key, iconWrap, pip);
      button.addEventListener('click', () => {
        this.callbacks.onSelectBlock(index);
      });
      this.hotbar.appendChild(button);
      this.slotButtons.push(button);
    });
  }

  private bindActions(): void {
    byId<HTMLButtonElement>('btn-play').addEventListener('click', () => this.callbacks.onPlay());
    byId<HTMLButtonElement>('btn-menu-controls').addEventListener('click', () =>
      this.openDialog('dialog-help'),
    );
    byId<HTMLButtonElement>('btn-menu-settings').addEventListener('click', () =>
      this.openDialog('dialog-settings'),
    );
    byId<HTMLButtonElement>('btn-resume').addEventListener('click', () => this.callbacks.onResume());
    byId<HTMLButtonElement>('btn-quit').addEventListener('click', () => this.callbacks.onQuit());
    byId<HTMLButtonElement>('btn-pause-settings').addEventListener('click', () =>
      this.openDialog('dialog-settings'),
    );
    byId<HTMLButtonElement>('btn-pause-controls').addEventListener('click', () =>
      this.openDialog('dialog-help'),
    );
    byId<HTMLButtonElement>('btn-pause-capture').addEventListener('click', () =>
      this.callbacks.onCapture(),
    );
    byId<HTMLButtonElement>('btn-screenshot').addEventListener('click', () =>
      this.callbacks.onCapture(),
    );
    byId<HTMLButtonElement>('btn-pause').addEventListener('click', () => this.callbacks.onPause());

    const dialogs = Array.from(document.querySelectorAll<HTMLDialogElement>('dialog.game-dialog'));
    for (const dialog of dialogs) {
      dialog.addEventListener('click', (event) => {
        if (event.target === dialog) dialog.close();
      });
      dialog.addEventListener('close', () => {
        this.dialogOpen = false;
        this.callbacks.onDialogChange(false);
        if (this.dialogOpener && document.contains(this.dialogOpener)) {
          this.dialogOpener.focus();
        }
        this.dialogOpener = null;
      });
      for (const closer of Array.from(dialog.querySelectorAll<HTMLElement>('[data-close-dialog]'))) {
        closer.addEventListener('click', () => dialog.close());
      }
    }
  }

  private bindSettings(): void {
    this.viewDistanceInput.addEventListener('input', () => this.readControlsIntoState());
    this.sensitivityInput.addEventListener('input', () => this.readControlsIntoState());
    this.fovInput.addEventListener('input', () => this.readControlsIntoState());
    this.soundInput.addEventListener('change', () => this.readControlsIntoState());
    byId<HTMLButtonElement>('btn-settings-reset').addEventListener('click', () => {
      this.settings = { ...DEFAULT_SETTINGS };
      this.syncSettingsInputs();
      saveSettings(this.settings);
      this.callbacks.onSettingsChange({ ...this.settings });
    });
  }

  private readControlsIntoState(): void {
    this.settings = sanitizeSettings({
      viewDistance: Number(this.viewDistanceInput.value),
      sensitivity: Number(this.sensitivityInput.value),
      fov: Number(this.fovInput.value),
      sound: this.soundInput.checked,
    });
    this.updateSettingOutputs();
    saveSettings(this.settings);
    this.callbacks.onSettingsChange({ ...this.settings });
  }

  private syncSettingsInputs(): void {
    this.viewDistanceInput.value = String(this.settings.viewDistance);
    this.sensitivityInput.value = String(this.settings.sensitivity);
    this.fovInput.value = String(this.settings.fov);
    this.soundInput.checked = this.settings.sound;
    this.updateSettingOutputs();
  }

  private updateSettingOutputs(): void {
    const s = this.settings;
    this.viewDistanceOutput.textContent = `${s.viewDistance} chunks · ${s.viewDistance * 16} blocks`;
    this.sensitivityOutput.textContent = `${s.sensitivity.toFixed(2)}×`;
    this.fovOutput.textContent = `${s.fov}°`;
    this.soundOutput.textContent = s.sound ? 'On' : 'Off';
  }

  openDialog(id: 'dialog-help' | 'dialog-settings'): void {
    const dialog = byId<HTMLDialogElement>(id);
    if (dialog.open) return;
    const active = document.activeElement;
    this.dialogOpener = active instanceof HTMLElement && active !== document.body ? active : null;
    if (id === 'dialog-settings') this.syncSettingsInputs();
    dialog.showModal();
    this.dialogOpen = true;
    this.callbacks.onDialogChange(true);
  }

  closeDialogs(): void {
    for (const dialog of Array.from(document.querySelectorAll<HTMLDialogElement>('dialog[open]'))) {
      dialog.close();
    }
  }

  isDialogOpen(): boolean {
    return this.dialogOpen;
  }

  showState(state: AppState): void {
    document.body.dataset.state = state;
    this.menuScreen.hidden = state !== 'menu';
    this.hud.hidden = state !== 'playing';
    this.pauseScreen.hidden = state !== 'paused';
    if (state !== 'playing') this.setPointerHint(null);
  }

  setReady(ready: boolean): void {
    document.body.dataset.ready = ready ? '1' : '0';
  }

  showLoading(title: string, meta = 'Generating terrain and chunk meshes…'): void {
    this.loadingStartedAt = performance.now();
    this.loaderTitle.textContent = title;
    this.loaderMeta.textContent = meta;
    this.loadingVeil.hidden = false;
    this.loaderProgress.style.width = '4%';
    this.loaderBar?.setAttribute('role', 'progressbar');
    this.loaderBar?.setAttribute('aria-valuemin', '0');
    this.loaderBar?.setAttribute('aria-valuemax', '100');
    this.loaderBar?.setAttribute('aria-valuenow', '4');
  }

  updateLoading(done: number, total: number, metaSuffix?: string): void {
    const ratio = total > 0 ? Math.max(0, Math.min(1, done / total)) : 0;
    const percent = Math.round(ratio * 100);
    this.loaderProgress.style.width = `${Math.max(4, percent)}%`;
    this.loaderBar?.setAttribute('aria-valuenow', String(Math.max(4, percent)));
    if (metaSuffix) {
      this.loaderMeta.textContent = metaSuffix;
    }
  }

  hideLoading(): void {
    this.loadingVeil.hidden = true;
  }

  /** Shortest time the loading veil stays visible to avoid a jarring flash. */
  canHideLoadingNow(minMs = 320): boolean {
    return performance.now() - this.loadingStartedAt >= minMs;
  }

  setHotbarSelection(index: number, announce = true): void {
    const count = HOTBAR_BLOCKS.length;
    const safe = ((index % count) + count) % count;
    this.selectedSlot = safe;
    this.slotButtons.forEach((button, i) => {
      const selected = i === safe;
      button.classList.toggle('is-selected', selected);
      button.setAttribute('aria-pressed', selected ? 'true' : 'false');
    });
    const blockId = HOTBAR_BLOCKS[safe];
    if (!blockId) return;
    const meta = metaFor(blockId);
    this.selectedIndex.textContent = String(safe + 1).padStart(2, '0');
    this.selectedName.textContent = meta.name;
    if (announce) {
      const selectedButton = this.slotButtons[safe];
      selectedButton?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }

  getSelectedSlot(): number {
    return this.selectedSlot;
  }

  updateHud(model: HudModel): void {
    const prev = this.lastHud;
    if (
      prev &&
      prev.flying === model.flying &&
      prev.biome === model.biome &&
      prev.x === model.x &&
      prev.y === model.y &&
      prev.z === model.z &&
      prev.underwater === model.underwater
    ) {
      return;
    }
    this.lastHud = { ...model };
    if (!prev || prev.flying !== model.flying) {
      this.modePill.classList.toggle('is-flying', model.flying);
      if (this.modeText) this.modeText.textContent = model.flying ? 'FLYING' : 'ON FOOT';
      if (this.modeIcon) this.modeIcon.textContent = model.flying ? '✦' : '▲';
    }
    if (!prev || prev.biome !== model.biome) {
      this.biomePill.textContent = model.biome;
    }
    if (
      !prev ||
      prev.x !== model.x ||
      prev.y !== model.y ||
      prev.z !== model.z
    ) {
      this.coordsEl.textContent = `X ${model.x} · Y ${model.y} · Z ${model.z}`;
    }
    if (!prev || prev.underwater !== model.underwater) {
      this.waterTint.classList.toggle('is-active', model.underwater);
      this.hud.classList.toggle('is-underwater', model.underwater);
    }
  }

  setPointerHint(text: string | null): void {
    if (!text) {
      this.pointerHint.hidden = true;
      return;
    }
    if (this.pointerHint.textContent !== text) this.pointerHint.textContent = text;
    this.pointerHint.hidden = false;
  }

  setPauseStats(stats: PauseStatsModel): void {
    const tri = stats.triangles >= 1000
      ? `${(stats.triangles / 1000).toFixed(1)}k`
      : String(stats.triangles);
    this.pauseStats.textContent =
      `${stats.renderedChunks} chunks · ${stats.loadedChunks} cached · ` +
      `${stats.drawCalls} draw calls · ${tri} triangles · ${stats.edits} edits`;
  }

  toast(message: string, tone: 'info' | 'warn' | 'success' = 'info'): void {
    while (this.toastContainer.children.length >= 4) {
      this.toastContainer.firstElementChild?.remove();
    }
    const el = document.createElement('div');
    el.className = `toast toast-${tone}`;
    el.textContent = message;
    this.toastContainer.appendChild(el);
    window.setTimeout(() => {
      el.classList.add('is-leaving');
      window.setTimeout(() => el.remove(), 260);
    }, 2600);
  }

  showFatalError(): void {
    const error = byId<HTMLElement>('webgl-error');
    error.hidden = false;
    this.hideLoading();
    this.menuScreen.hidden = true;
    this.pauseScreen.hidden = true;
    this.hud.hidden = true;
  }
}
