/**
 * Shader materials for the world.
 *
 * All of them share one set of uniform objects, so fog and time are updated in
 * a single place. Colours are authored and written in display (sRGB) space:
 * the shaders never call three's colour-space conversion, which keeps the
 * look identical to the hex values used by the DOM UI.
 */
import * as THREE from 'three';
import { POSITION_SCALE } from '../game/config';

export interface SceneUniforms {
  readonly uAtlas: { value: THREE.DataArrayTexture };
  readonly uFogColor: { value: THREE.Vector3 };
  readonly uFogNear: { value: number };
  readonly uFogFar: { value: number };
  readonly uCloudFogNear: { value: number };
  readonly uCloudFogFar: { value: number };
  /** Colour multiplied in at full shade (cool, so shadows lean blue). */
  readonly uShadowTint: { value: THREE.Vector3 };
  /** Colour multiplied in at zero shade (slightly warm). */
  readonly uLightTint: { value: THREE.Vector3 };
  readonly uTime: { value: number };
}

export const srgb = (hex: number): THREE.Vector3 =>
  new THREE.Vector3(((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255);

export function createSceneUniforms(atlas: THREE.DataArrayTexture): SceneUniforms {
  return {
    uAtlas: { value: atlas },
    uFogColor: { value: srgb(0xcfe9f7) },
    uFogNear: { value: 60 },
    uFogFar: { value: 120 },
    uCloudFogNear: { value: 90 },
    uCloudFogFar: { value: 240 },
    uShadowTint: { value: srgb(0x6f7fb8) },
    uLightTint: { value: srgb(0xfffaf0) },
    uTime: { value: 0 },
  };
}

const CHUNK_VERTEX = /* glsl */ `
attribute float aLayer;
attribute float aShade;
varying vec2 vUv;
varying float vLayer;
varying float vShade;
varying float vDist;
varying vec3 vWorld;

void main() {
  vUv = uv;
  vLayer = aLayer;
  vShade = aShade;
  vec3 local = position * ${(1 / POSITION_SCALE).toFixed(6)};
  vWorld = (modelMatrix * vec4(local, 1.0)).xyz;
  vec4 view = modelViewMatrix * vec4(local, 1.0);
  vDist = length(view.xyz);
  gl_Position = projectionMatrix * view;
}
`;

const CHUNK_FRAGMENT = /* glsl */ `
precision highp sampler2DArray;
uniform sampler2DArray uAtlas;
uniform vec3 uFogColor;
uniform vec3 uShadowTint;
uniform vec3 uLightTint;
uniform float uFogNear;
uniform float uFogFar;
varying vec2 vUv;
varying float vLayer;
varying float vShade;
varying float vDist;

void main() {
  vec4 tex = texture(uAtlas, vec3(vUv, floor(vLayer + 0.5)));
  if (tex.a < 0.4) discard;
  vec3 color = tex.rgb * mix(uShadowTint, uLightTint, vShade);
  float fog = smoothstep(uFogNear, uFogFar, vDist);
  gl_FragColor = vec4(mix(color, uFogColor, fog), 1.0);
}
`;

const WATER_FRAGMENT = /* glsl */ `
precision highp sampler2DArray;
uniform sampler2DArray uAtlas;
uniform vec3 uFogColor;
uniform vec3 uShadowTint;
uniform vec3 uLightTint;
uniform float uFogNear;
uniform float uFogFar;
uniform float uTime;
varying vec2 vUv;
varying float vLayer;
varying float vShade;
varying float vDist;
varying vec3 vWorld;

void main() {
  vec4 tex = texture(uAtlas, vec3(vUv, floor(vLayer + 0.5)));
  vec3 color = tex.rgb * mix(uShadowTint, uLightTint, vShade);
  // A slow crossing wave pattern keeps large water surfaces alive.
  float wave = sin(vWorld.x * 1.3 + uTime * 1.1) * sin(vWorld.z * 1.7 - uTime * 0.9);
  color += 0.035 * wave;
  float fog = smoothstep(uFogNear, uFogFar, vDist);
  gl_FragColor = vec4(mix(color, uFogColor, fog), mix(0.76, 1.0, fog));
}
`;

const CLOUD_VERTEX = /* glsl */ `
attribute vec3 aColor;
varying vec3 vColor;
varying float vDist;

void main() {
  vColor = aColor;
  vec4 view = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  vDist = length(view.xyz);
  gl_Position = projectionMatrix * view;
}
`;

const CLOUD_FRAGMENT = /* glsl */ `
uniform vec3 uFogColor;
uniform float uCloudFogNear;
uniform float uCloudFogFar;
varying vec3 vColor;
varying float vDist;

void main() {
  float fog = smoothstep(uCloudFogNear, uCloudFogFar, vDist);
  gl_FragColor = vec4(mix(vColor, uFogColor, fog), 1.0);
}
`;

export function createChunkMaterial(uniforms: SceneUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'LoamChunk',
    uniforms: {
      uAtlas: uniforms.uAtlas,
      uFogColor: uniforms.uFogColor,
      uFogNear: uniforms.uFogNear,
      uFogFar: uniforms.uFogFar,
      uShadowTint: uniforms.uShadowTint,
      uLightTint: uniforms.uLightTint,
    },
    vertexShader: CHUNK_VERTEX,
    fragmentShader: CHUNK_FRAGMENT,
  });
}

export function createWaterMaterial(uniforms: SceneUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'LoamWater',
    uniforms: {
      uAtlas: uniforms.uAtlas,
      uFogColor: uniforms.uFogColor,
      uFogNear: uniforms.uFogNear,
      uFogFar: uniforms.uFogFar,
      uShadowTint: uniforms.uShadowTint,
      uLightTint: uniforms.uLightTint,
      uTime: uniforms.uTime,
    },
    vertexShader: CHUNK_VERTEX,
    fragmentShader: WATER_FRAGMENT,
    transparent: true,
    depthWrite: false,
    // Visible from below when the player dives.
    side: THREE.DoubleSide,
  });
}

export function createCloudMaterial(uniforms: SceneUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'LoamCloud',
    uniforms: {
      uFogColor: uniforms.uFogColor,
      uCloudFogNear: uniforms.uCloudFogNear,
      uCloudFogFar: uniforms.uCloudFogFar,
    },
    vertexShader: CLOUD_VERTEX,
    fragmentShader: CLOUD_FRAGMENT,
  });
}
