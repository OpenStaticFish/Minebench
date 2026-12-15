import * as THREE from 'three';
import { CHUNK_SIZE } from './constants';
import { metaFor, type BlockId } from './blocks';
import { buildChunkGeometries, type ChunkGeometries } from './mesher';
import { createSky, SKY_PALETTE, SUN_DIRECTION, type SkyRig } from './sky';
import type { ArtPack } from './textures';
import { World } from './world';

interface ChunkRender {
  readonly cx: number;
  readonly cz: number;
  readonly group: THREE.Group;
  readonly geometries: THREE.BufferGeometry[];
}

interface DesiredChunk {
  readonly cx: number;
  readonly cz: number;
  readonly dist2: number;
}

export interface StreamingProgress {
  readonly done: number;
  readonly total: number;
  readonly complete: boolean;
}

export interface EngineStats {
  readonly renderedChunks: number;
  readonly loadedChunks: number;
  readonly drawCalls: number;
  readonly triangles: number;
}

interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  r: number;
  g: number;
  b: number;
}

interface BlockCoordinate {
  cx: number;
  cz: number;
}

const MAX_PARTICLES = 220;
const MESH_KEEP_MARGIN = 0.8;
const WORLD_KEEP_MARGIN = 2.2;

function renderKey(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

function isCoordIn(list: BlockCoordinate[], cx: number, cz: number): boolean {
  return list.some((c) => c.cx === cx && c.cz === cz);
}

/**
 * Procedural water shader. Working in world coordinates eliminates the tiling
 * moiré of a per-face texture: broad swells, warm horizon reflection and
 * golden-hour glints are evaluated per pixel and animate smoothly.
 */
function createWaterMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uDeep: { value: new THREE.Color('#1c6f8f') },
      uShallow: { value: new THREE.Color('#3aa3ba') },
      uHighlight: { value: new THREE.Color('#8fd9de') },
      uHorizon: { value: new THREE.Color('#ffd2a0') },
      uSunColor: { value: new THREE.Color('#ffe3ad') },
      uSunDir: { value: SUN_DIRECTION.clone() },
      uFogColor: { value: new THREE.Color(SKY_PALETTE.fog) },
      uFogRange: { value: new THREE.Vector2(44, 100) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorldPos = world.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uDeep;
      uniform vec3 uShallow;
      uniform vec3 uHighlight;
      uniform vec3 uHorizon;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      uniform vec3 uFogColor;
      uniform vec2 uFogRange;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      void main() {
        vec2 p = vWorldPos.xz;
        float t = uTime;
        float dist = length(cameraPosition - vWorldPos);

        // Broad, slow swells evaluated in metres. Long wavelengths stay smooth
        // all the way to the horizon instead of aliasing into stripes.
        float swell =
          sin(p.x * 0.19 + p.y * 0.13 + t * 0.42) * 0.48 +
          sin(p.y * 0.27 - p.x * 0.11 - t * 0.34 + 1.4) * 0.30 +
          sin((p.x + p.y) * 0.09 + t * 0.22 + 0.6) * 0.22;
        // Shorter wind ripples fade out with distance so they never sparkle
        // into a moiré grid at grazing angles.
        float rippleFade = 1.0 - smoothstep(14.0, 58.0, dist);
        float ripple =
          (sin(p.x * 0.62 + p.y * 0.41 + t * 0.8) * 0.10 +
            sin(p.y * 0.88 - p.x * 0.47 - t * 0.95 + 0.5) * 0.07) * rippleFade;
        float w = swell + ripple;

        float tone = smoothstep(-0.72, 0.66, w);
        vec3 col = mix(uDeep, uShallow, tone);
        col = mix(col, uHighlight, smoothstep(0.42, 0.92, w) * 0.34);

        // Side faces facing the camera read deeper than the top surface.
        float topness = smoothstep(-0.15, 0.75, vWorldNormal.y);
        col *= mix(0.68, 1.0, topness);

        // Grazing angles pick up a soft veil of the warm horizon sky.
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float grazing = pow(1.0 - clamp(abs(viewDir.y), 0.0, 1.0), 3.4);
        col = mix(col, uHorizon, grazing * 0.28 * topness);

        // A gentle golden lane of reflected sunlight on the water.
        vec2 sunAz = normalize(uSunDir.xz);
        vec2 toFrag = normalize(vWorldPos.xz - cameraPosition.xz + vec2(0.0001));
        float towardSun = pow(max(dot(toFrag, sunAz), 0.0), 3.0);
        float shimmer = smoothstep(0.18, 0.85, w) * towardSun;
        col += uSunColor * shimmer * 0.26 * topness;

        float fogFactor = smoothstep(uFogRange.x * 1.08, uFogRange.y * 1.08, dist);
        col = mix(col, uFogColor, fogFactor * 0.92);

        gl_FragColor = vec4(col, 0.9);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

export class GameEngine {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
  readonly world: World;
  readonly sky: SkyRig;
  readonly art: ArtPack;

  private readonly canvas: HTMLCanvasElement;
  private readonly opaqueMaterial: THREE.MeshLambertMaterial;
  private readonly cutoutMaterial: THREE.MeshLambertMaterial;
  private readonly waterMaterial: THREE.ShaderMaterial;
  private readonly chunkRenders = new Map<string, ChunkRender>();

  private radius = 5;
  private desired: DesiredChunk[] = [];
  private desiredKey = '';
  private needsPrune = true;

  private readonly highlight: THREE.Group;
  private readonly highlightFill: THREE.Mesh;

  private readonly particleGeometry: THREE.BufferGeometry;
  private readonly particlePositions = new Float32Array(MAX_PARTICLES * 3);
  private readonly particleColors = new Float32Array(MAX_PARTICLES * 3);
  private readonly particles: Particle[] = [];
  private readonly particleRandom = (() => {
    let s = 0x9e3779b9;
    return () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  })();

  constructor(canvas: HTMLCanvasElement, seed: number, art: ArtPack) {
    this.canvas = canvas;
    this.art = art;
    this.world = new World(seed);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      // Keeps the frame readable for the in-game screenshot capture path.
      preserveDrawingBuffer: true,
      alpha: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setClearColor(SKY_PALETTE.horizon, 1);

    this.camera = new THREE.PerspectiveCamera(78, 16 / 9, 0.08, 520);
    this.camera.rotation.order = 'YXZ';

    this.scene.fog = new THREE.Fog(SKY_PALETTE.fog, 36, 90);
    this.sky = createSky(this.scene);

    this.opaqueMaterial = new THREE.MeshLambertMaterial({
      map: art.atlasTexture,
      vertexColors: true,
    });
    this.cutoutMaterial = new THREE.MeshLambertMaterial({
      map: art.atlasTexture,
      vertexColors: true,
      alphaTest: 0.45,
      side: THREE.DoubleSide,
    });
    this.waterMaterial = createWaterMaterial();

    // Selection highlight: soft fill + crisp cream edges.
    const box = new THREE.BoxGeometry(1.006, 1.006, 1.006);
    const edges = new THREE.EdgesGeometry(box);
    const line = new THREE.LineSegments(
      edges,
      new THREE.LineBasicMaterial({
        color: 0xfff2c4,
        transparent: true,
        opacity: 0.95,
        depthTest: true,
        fog: false,
      }),
    );
    this.highlightFill = new THREE.Mesh(
      box,
      new THREE.MeshBasicMaterial({
        color: 0xfff2c4,
        transparent: true,
        opacity: 0.1,
        depthWrite: false,
        depthTest: true,
        fog: false,
        side: THREE.DoubleSide,
      }),
    );
    this.highlightFill.renderOrder = 4;
    line.renderOrder = 5;
    this.highlight = new THREE.Group();
    this.highlight.add(this.highlightFill, line);
    this.highlight.visible = false;
    this.scene.add(this.highlight);

    // Block break particles.
    this.particleGeometry = new THREE.BufferGeometry();
    for (let i = 0; i < MAX_PARTICLES; i++) this.particlePositions[i * 3 + 1] = -1000;
    const posAttr = new THREE.BufferAttribute(this.particlePositions, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    const colAttr = new THREE.BufferAttribute(this.particleColors, 3);
    colAttr.setUsage(THREE.DynamicDrawUsage);
    this.particleGeometry.setAttribute('position', posAttr);
    this.particleGeometry.setAttribute('color', colAttr);
    this.particleGeometry.setDrawRange(0, 0);
    const particleMaterial = new THREE.PointsMaterial({
      size: 0.15,
      vertexColors: true,
      sizeAttenuation: true,
    });
    const points = new THREE.Points(this.particleGeometry, particleMaterial);
    points.frustumCulled = false;
    this.scene.add(points);

    this.setViewDistance(this.radius);
    this.resize();
  }

  resize(): void {
    const width = Math.max(1, this.canvas.clientWidth || window.innerWidth);
    const height = Math.max(1, this.canvas.clientHeight || window.innerHeight);
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  setFov(fov: number): void {
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
  }

  setViewDistance(radius: number): void {
    const next = Math.max(1, Math.round(radius));
    if (next === this.radius && this.desiredKey !== '') return;
    this.radius = next;
    this.desiredKey = '';
    this.needsPrune = true;
    const fog = this.scene.fog;
    if (fog instanceof THREE.Fog) {
      const span = this.radius * CHUNK_SIZE;
      fog.near = Math.max(24, span * 0.56);
      fog.far = span * 1.05 + 6;
      this.waterMaterial.uniforms.uFogRange?.value.set(fog.near, fog.far);
      const fogColor = this.waterMaterial.uniforms.uFogColor?.value as THREE.Color | undefined;
      fogColor?.copy(fog.color);
    }
  }

  getViewDistance(): number {
    return this.radius;
  }

  private ensureDesired(ccx: number, ccz: number): void {
    const key = `${ccx},${ccz},${this.radius}`;
    if (key === this.desiredKey) return;
    const list: DesiredChunk[] = [];
    const maxDist = this.radius + 0.45;
    const ir = Math.ceil(this.radius);
    for (let dz = -ir; dz <= ir; dz++) {
      for (let dx = -ir; dx <= ir; dx++) {
        const dist2 = dx * dx + dz * dz;
        if (Math.sqrt(dist2) <= maxDist) {
          list.push({ cx: ccx + dx, cz: ccz + dz, dist2 });
        }
      }
    }
    list.sort((a, b) => a.dist2 - b.dist2);
    this.desired = list;
    this.desiredKey = key;
    this.needsPrune = true;
  }

  private buildChunkRender(cx: number, cz: number): void {
    const geometries: ChunkGeometries = buildChunkGeometries(this.world, cx, cz);
    const group = new THREE.Group();
    group.position.set(cx * CHUNK_SIZE, 0, cz * CHUNK_SIZE);
    group.matrixAutoUpdate = false;
    group.updateMatrix();

    const stored: THREE.BufferGeometry[] = [];
    const addMesh = (
      geometry: THREE.BufferGeometry | null,
      material: THREE.Material,
      renderOrder: number,
    ): void => {
      if (!geometry) return;
      const mesh = new THREE.Mesh(geometry, material);
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      mesh.renderOrder = renderOrder;
      group.add(mesh);
      stored.push(geometry);
    };

    addMesh(geometries.opaque, this.opaqueMaterial, 0);
    addMesh(geometries.cutout, this.cutoutMaterial, 1);
    addMesh(geometries.water, this.waterMaterial, 2);

    if (stored.length === 0) {
      // Could happen for an entirely empty chunk; still record it as built so
      // streaming progress completes.
      this.chunkRenders.set(renderKey(cx, cz), { cx, cz, group, geometries: stored });
      return;
    }

    this.scene.add(group);
    this.chunkRenders.set(renderKey(cx, cz), { cx, cz, group, geometries: stored });
  }

  private disposeChunkRender(entry: ChunkRender): void {
    this.scene.remove(entry.group);
    for (const geometry of entry.geometries) geometry.dispose();
    entry.geometries.length = 0;
  }

  private prune(ccx: number, ccz: number): void {
    for (const [key, entry] of Array.from(this.chunkRenders.entries())) {
      if (Math.hypot(entry.cx - ccx, entry.cz - ccz) > this.radius + MESH_KEEP_MARGIN) {
        this.disposeChunkRender(entry);
        this.chunkRenders.delete(key);
      }
    }
    this.world.pruneChunks(ccx, ccz, this.radius + WORLD_KEEP_MARGIN);
  }

  /** Streams chunk meshes around a focus point with a per-frame time budget. */
  updateStreaming(focusX: number, focusZ: number, budgetMs = 6): void {
    const ccx = Math.floor(focusX / CHUNK_SIZE);
    const ccz = Math.floor(focusZ / CHUNK_SIZE);
    this.ensureDesired(ccx, ccz);

    const start = performance.now();
    for (const coord of this.desired) {
      const key = renderKey(coord.cx, coord.cz);
      if (this.chunkRenders.has(key)) continue;
      this.buildChunkRender(coord.cx, coord.cz);
      if (performance.now() - start >= budgetMs) break;
    }

    if (this.needsPrune) {
      this.prune(ccx, ccz);
      this.needsPrune = false;
    }
  }

  getProgress(focusX: number, focusZ: number): StreamingProgress {
    const ccx = Math.floor(focusX / CHUNK_SIZE);
    const ccz = Math.floor(focusZ / CHUNK_SIZE);
    this.ensureDesired(ccx, ccz);
    let done = 0;
    for (const coord of this.desired) {
      if (this.chunkRenders.has(renderKey(coord.cx, coord.cz))) done++;
    }
    const total = this.desired.length;
    return { done, total, complete: done >= total };
  }

  /** Rebuilds the chunk containing (wx,wz) plus border neighbours it touches. */
  refreshAfterEdit(wx: number, wz: number): void {
    const cx = Math.floor(wx / CHUNK_SIZE);
    const cz = Math.floor(wz / CHUNK_SIZE);
    const lx = wx - cx * CHUNK_SIZE;
    const lz = wz - cz * CHUNK_SIZE;
    const targets: BlockCoordinate[] = [{ cx, cz }];
    if (lx === 0) targets.push({ cx: cx - 1, cz });
    if (lx === CHUNK_SIZE - 1) targets.push({ cx: cx + 1, cz });
    if (lz === 0) targets.push({ cx, cz: cz - 1 });
    if (lz === CHUNK_SIZE - 1) targets.push({ cx, cz: cz + 1 });
    if (lx === 0 && lz === 0) targets.push({ cx: cx - 1, cz: cz - 1 });
    if (lx === CHUNK_SIZE - 1 && lz === 0) targets.push({ cx: cx + 1, cz: cz - 1 });
    if (lx === 0 && lz === CHUNK_SIZE - 1) targets.push({ cx: cx - 1, cz: cz + 1 });
    if (lx === CHUNK_SIZE - 1 && lz === CHUNK_SIZE - 1) targets.push({ cx: cx + 1, cz: cz + 1 });

    for (const target of targets) {
      const key = renderKey(target.cx, target.cz);
      const existing = this.chunkRenders.get(key);
      if (!existing) continue;
      this.disposeChunkRender(existing);
      this.chunkRenders.delete(key);
      this.buildChunkRender(target.cx, target.cz);
    }
  }

  /** Replaces a block in world data and refreshes affected chunk meshes. */
  setBlock(wx: number, wy: number, wz: number, block: BlockId): boolean {
    if (!this.world.setBlock(wx, wy, wz, block)) return false;
    this.refreshAfterEdit(wx, wz);
    return true;
  }

  setHighlight(hit: { x: number; y: number; z: number } | null): void {
    if (!hit) {
      this.highlight.visible = false;
      return;
    }
    this.highlight.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
    this.highlight.visible = true;
  }

  emitBlockParticles(wx: number, wy: number, wz: number, block: BlockId): void {
    const meta = metaFor(block);
    const colors = meta.swatch.map((hex) => new THREE.Color(hex));
    for (let i = 0; i < 14; i++) {
      if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
      const baseColor = colors[Math.floor(this.particleRandom() * colors.length)] ?? colors[0];
      if (!baseColor) continue;
      const life = 0.38 + this.particleRandom() * 0.42;
      this.particles.push({
        x: wx + 0.2 + this.particleRandom() * 0.6,
        y: wy + 0.2 + this.particleRandom() * 0.6,
        z: wz + 0.2 + this.particleRandom() * 0.6,
        vx: (this.particleRandom() - 0.5) * 3.2,
        vy: 1.4 + this.particleRandom() * 2.6,
        vz: (this.particleRandom() - 0.5) * 3.2,
        life,
        maxLife: life,
        r: baseColor.r * (0.85 + this.particleRandom() * 0.3),
        g: baseColor.g * (0.85 + this.particleRandom() * 0.3),
        b: baseColor.b * (0.85 + this.particleRandom() * 0.3),
      });
    }
  }

  private updateParticles(dt: number): void {
    if (this.particles.length === 0) {
      this.particleGeometry.setDrawRange(0, 0);
      return;
    }
    const step = Math.min(dt, 0.05);
    let alive = 0;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      if (!p) continue;
      p.life -= step;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy -= 13 * step;
      p.x += p.vx * step;
      p.y += p.vy * step;
      p.z += p.vz * step;
    }
    for (const p of this.particles) {
      if (alive >= MAX_PARTICLES) break;
      const fade = Math.max(0, Math.min(1, p.life / p.maxLife));
      this.particlePositions[alive * 3] = p.x;
      this.particlePositions[alive * 3 + 1] = p.y;
      this.particlePositions[alive * 3 + 2] = p.z;
      // Particles shrink visually by fading colour toward warm shadow as they age.
      const dim = 0.35 + 0.65 * fade;
      this.particleColors[alive * 3] = p.r * dim;
      this.particleColors[alive * 3 + 1] = p.g * dim;
      this.particleColors[alive * 3 + 2] = p.b * dim;
      alive++;
    }
    this.particleGeometry.setDrawRange(0, alive);
    const pos = this.particleGeometry.getAttribute('position');
    const col = this.particleGeometry.getAttribute('color');
    pos.needsUpdate = true;
    col.needsUpdate = true;
  }

  /** Per-frame animation update (sky, clouds, water, particles). */
  update(dt: number, elapsed: number): void {
    const timeUniform = this.waterMaterial.uniforms.uTime;
    if (timeUniform) timeUniform.value = elapsed;
    this.sky.update(this.camera, elapsed);
    this.updateParticles(dt);
    const pulse = 0.08 + 0.04 * Math.sin(elapsed * 4);
    const fillMat = this.highlightFill.material as THREE.MeshBasicMaterial;
    fillMat.opacity = pulse;
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  getStats(): EngineStats {
    return {
      renderedChunks: this.chunkRenders.size,
      loadedChunks: this.world.loadedChunkCount,
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
    };
  }

  dispose(): void {
    for (const entry of this.chunkRenders.values()) this.disposeChunkRender(entry);
    this.chunkRenders.clear();
    this.world.pruneChunks(0, 0, -1);
    this.opaqueMaterial.dispose();
    this.cutoutMaterial.dispose();
    this.waterMaterial.dispose();
    this.particleGeometry.dispose();
    this.art.atlasTexture.dispose();
    this.renderer.dispose();
  }
}

export { isCoordIn };
