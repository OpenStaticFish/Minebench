import * as THREE from 'three';
import { SUN_AZIMUTH } from './constants';
import { hash2 } from './noise';

export const SKY_PALETTE = {
  zenith: '#266795',
  mid: '#82bad0',
  horizon: '#ffd09c',
  groundHaze: '#e3c49e',
  fog: '#f4d0a4',
  sun: '#ffe6b0',
  sunLight: '#ffe8c2',
  hemiSky: '#d3ecff',
  hemiGround: '#8f7c55',
  cloud: '#fff8ee',
  cloudShade: '#f0cdb0',
} as const;

/** Visual direction of the sun in the sky shader (low golden-hour sun). */
export const SUN_DIRECTION = new THREE.Vector3(SUN_AZIMUTH.x, 0.235, SUN_AZIMUTH.z).normalize();

/**
 * Direction the directional light lives at. Slightly higher than the painted
 * sun so top faces stay bright and readable instead of raking at 14 degrees.
 */
const LIGHT_DIRECTION = new THREE.Vector3(-0.62, 0.62, 0.4).normalize();

interface CloudBox {
  readonly ox: number;
  readonly oy: number;
  readonly oz: number;
  readonly sx: number;
  readonly sy: number;
  readonly sz: number;
}

interface Cloud {
  readonly baseX: number;
  readonly baseZ: number;
  readonly height: number;
  readonly phase: number;
  readonly boxes: readonly CloudBox[];
}

const CLOUD_WRAP = 440;
const CLOUD_DRIFT_SPEED = 1.35;
const CLOUD_COUNT = 56;

function wrap(value: number, span: number): number {
  const half = span / 2;
  let v = (value + half) % span;
  if (v < 0) v += span;
  return v - half;
}

function makeClouds(): Cloud[] {
  const clouds: Cloud[] = [];
  for (let i = 0; i < CLOUD_COUNT; i++) {
    const r1 = hash2(i, 17, 9001);
    const r2 = hash2(i, 41, 9001);
    const r3 = hash2(i, 73, 9001);
    const r4 = hash2(i, 97, 9001);
    const r5 = hash2(i, 113, 9001);
    const r6 = hash2(i, 139, 9001);
    const mainW = 16 + r1 * 22;
    const mainD = 9 + r2 * 13;
    const mainH = 2.6 + r3 * 1.6;
    const boxes: CloudBox[] = [
      { ox: 0, oy: 0, oz: 0, sx: mainW, sy: mainH, sz: mainD },
      {
        ox: (r3 - 0.5) * mainW * 0.5,
        oy: mainH * 0.55,
        oz: (r4 - 0.5) * mainD * 0.55,
        sx: mainW * (0.48 + r5 * 0.18),
        sy: mainH * (0.8 + r6 * 0.3),
        sz: mainD * (0.62 + r1 * 0.18),
      },
      {
        ox: (r1 - 0.5) * mainW * 0.95,
        oy: -mainH * 0.22,
        oz: (r5 - 0.5) * mainD * 0.7,
        sx: mainW * (0.3 + r4 * 0.14),
        sy: mainH * (0.66 + r2 * 0.2),
        sz: mainD * (0.52 + r3 * 0.18),
      },
      {
        ox: (r2 - 0.5) * mainW * 0.72,
        oy: -mainH * 0.3,
        oz: (r6 - 0.5) * mainD * 0.85,
        sx: mainW * (0.24 + r5 * 0.12),
        sy: mainH * 0.62,
        sz: mainD * (0.42 + r1 * 0.16),
      },
    ];
    if (r6 > 0.38) {
      boxes.push({
        ox: (r5 - 0.5) * mainW * 0.34,
        oy: mainH * 1.05,
        oz: (r2 - 0.5) * mainD * 0.4,
        sx: mainW * (0.28 + r3 * 0.12),
        sy: mainH * (0.64 + r4 * 0.2),
        sz: mainD * (0.42 + r5 * 0.16),
      });
    }
    // Keep a soft "sun window" clear near the golden-hour sun azimuth so the
    // low sun and its bloom stay readable instead of hiding behind a cloud.
    let baseX = (hash2(i, 131, 9001) - 0.5) * CLOUD_WRAP;
    let baseZ = (hash2(i, 157, 9001) - 0.5) * CLOUD_WRAP;
    const radius = Math.hypot(baseX, baseZ) || 1;
    let angle = Math.atan2(baseZ, baseX);
    const sunAngle = Math.atan2(SUN_DIRECTION.z, SUN_DIRECTION.x);
    let delta = angle - sunAngle;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    if (Math.abs(delta) < 0.26) {
      angle = sunAngle + (delta >= 0 ? 0.32 : -0.32);
      baseX = Math.cos(angle) * radius;
      baseZ = Math.sin(angle) * radius;
    }
    clouds.push({
      baseX,
      baseZ,
      height: 74 + hash2(i, 181, 9001) * 16,
      phase: hash2(i, 233, 9001) * Math.PI * 2,
      boxes,
    });
  }
  return clouds;
}

export interface SkyRig {
  readonly sunLight: THREE.DirectionalLight;
  readonly hemiLight: THREE.HemisphereLight;
  update(camera: THREE.Camera, elapsed: number): void;
}

export function createSky(scene: THREE.Scene): SkyRig {
  scene.background = new THREE.Color(SKY_PALETTE.horizon);

  const skyGeometry = new THREE.SphereGeometry(430, 32, 20);
  const skyMaterial = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uZenith: { value: new THREE.Color(SKY_PALETTE.zenith) },
      uMid: { value: new THREE.Color(SKY_PALETTE.mid) },
      uHorizon: { value: new THREE.Color(SKY_PALETTE.horizon) },
      uGround: { value: new THREE.Color(SKY_PALETTE.groundHaze) },
      uSunColor: { value: new THREE.Color(SKY_PALETTE.sun) },
      uSunDir: { value: SUN_DIRECTION.clone() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uZenith;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      varying vec3 vDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 345.45));
        p += dot(p, p + 34.345);
        return fract(p.x * p.y);
      }

      void main() {
        vec3 dir = normalize(vDir);
        float h = dir.y;

        // Warm cream horizon melting up through pale teal into deep sky blue.
        vec3 sky = mix(uHorizon, uMid, smoothstep(0.0, 0.17, h));
        sky = mix(sky, uZenith, smoothstep(0.14, 0.68, h));

        if (h < 0.0) {
          sky = mix(uHorizon, uGround, smoothstep(0.0, -0.14, h));
        }

        vec3 sunDir = normalize(uSunDir);
        float sunDot = max(dot(dir, sunDir), 0.0);

        // Layered sun: crisp disc, bright inner bloom, broad apricot wash.
        float disc = smoothstep(0.9995, 0.99982, sunDot);
        sky = mix(sky, vec3(1.0, 0.96, 0.84), disc);
        sky += uSunColor * pow(sunDot, 60.0) * 0.72;
        sky += uSunColor * pow(sunDot, 8.0) * 0.34;

        // Horizon-wide warmth strongest toward the sun azimuth.
        float horizonBand = 1.0 - smoothstep(0.0, 0.3, abs(h));
        float sunAzimuth = max(dot(normalize(vec3(dir.x, 0.0, dir.z)), normalize(vec3(sunDir.x, 0.0, sunDir.z))), 0.0);
        sky += vec3(0.32, 0.13, 0.03) * horizonBand * pow(sunAzimuth, 2.0) * 0.72;

        // Fine dither prevents banding in the soft gradient.
        sky += (hash21(gl_FragCoord.xy) - 0.5) / 190.0;

        gl_FragColor = vec4(sky, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const skyDome = new THREE.Mesh(skyGeometry, skyMaterial);
  skyDome.frustumCulled = false;
  skyDome.renderOrder = -10;
  scene.add(skyDome);

  const hemiLight = new THREE.HemisphereLight(SKY_PALETTE.hemiSky, SKY_PALETTE.hemiGround, 1.5);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(SKY_PALETTE.sunLight, 2.35);
  sunLight.position.copy(LIGHT_DIRECTION).multiplyScalar(120);
  scene.add(sunLight);
  scene.add(sunLight.target);

  // Chunky voxel clouds, drawn as one instanced mesh. Opaque, warm-lit boxes
  // avoid transparency sorting artefacts while keeping a soft storybook feel.
  const clouds = makeClouds();
  const totalBoxes = clouds.reduce((sum, cloud) => sum + cloud.boxes.length, 0);
  const boxGeometry = new THREE.BoxGeometry(1, 1, 1);
  const cloudMaterial = new THREE.MeshLambertMaterial({
    color: '#fffaf1',
    emissive: new THREE.Color('#ffd0a0'),
    emissiveIntensity: 0.62,
    fog: false,
  });
  const cloudMesh = new THREE.InstancedMesh(boxGeometry, cloudMaterial, totalBoxes);
  cloudMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  cloudMesh.frustumCulled = false;
  cloudMesh.renderOrder = -5;
  scene.add(cloudMesh);

  const dummy = new THREE.Object3D();
  const cloudTints = [
    new THREE.Color('#fffaf2'),
    new THREE.Color('#fff4e4'),
    new THREE.Color('#ffeede'),
    new THREE.Color('#fff6ec'),
  ];
  const update = (camera: THREE.Camera, elapsed: number): void => {
    skyDome.position.copy(camera.position);

    let index = 0;
    for (let i = 0; i < clouds.length; i++) {
      const cloud = clouds[i];
      if (!cloud) continue;
      const drift = elapsed * CLOUD_DRIFT_SPEED + cloud.baseX;
      const cx = wrap(drift, CLOUD_WRAP) + camera.position.x;
      const cz = wrap(cloud.baseZ, CLOUD_WRAP) + camera.position.z;
      const bob = Math.sin(elapsed * 0.08 + cloud.phase) * 0.35;
      const cy = cloud.height + bob;
      const tint = cloudTints[i % cloudTints.length] ?? cloudTints[0];

      for (let b = 0; b < cloud.boxes.length; b++) {
        const box = cloud.boxes[b];
        if (!box) continue;
        // Sub-boxes sway fractionally so the silhouette feels alive but chunky.
        const sway = Math.sin(elapsed * 0.12 + cloud.phase + box.ox) * 0.25;
        dummy.position.set(cx + box.ox + sway, cy + box.oy, cz + box.oz);
        dummy.scale.set(box.sx, box.sy, box.sz);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        cloudMesh.setMatrixAt(index, dummy.matrix);
        if (tint) cloudMesh.setColorAt(index, tint);
        index++;
      }
    }
    cloudMesh.instanceMatrix.needsUpdate = true;
    if (cloudMesh.instanceColor) cloudMesh.instanceColor.needsUpdate = true;
  };

  return { sunLight, hemiLight, update };
}
