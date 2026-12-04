/**
 * Sky dome: a gradient from horizon haze to zenith blue with a square sun.
 * The horizon colour is the same colour the distance fog fades terrain to, so
 * the edge of the loaded world dissolves into the sky instead of ending.
 */
import * as THREE from 'three';
import { srgb } from './materials';

export const SKY_HORIZON = 0xcfe9f7;
export const SKY_ZENITH = 0x3b82d6;
export const SUN_COLOR = 0xfff3d2;
/** Direction towards the sun. The mesher's face shading assumes the same side. */
export const SUN_DIRECTION = new THREE.Vector3(0.55, 0.62, 0.56).normalize();

const WATER_HORIZON = 0x1f6f9c;
const WATER_ZENITH = 0x145a86;

const VERTEX = /* glsl */ `
varying vec3 vDir;

void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
varying vec3 vDir;

void main() {
  vec3 dir = normalize(vDir);
  float height = clamp(dir.y, 0.0, 1.0);
  vec3 color = mix(uHorizon, uZenith, pow(height, 0.5));

  // Square sun: project the view direction onto the sun's tangent plane and
  // test against a box instead of a disc.
  float facing = dot(dir, uSunDir);
  vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), uSunDir));
  vec3 up = cross(uSunDir, right);
  vec2 q = vec2(dot(dir, right), dot(dir, up)) / max(facing, 0.0001);
  float sun = step(max(abs(q.x), abs(q.y)), 0.05) * step(0.0, facing);
  float glow = pow(max(facing, 0.0), 180.0) * 0.45 + pow(max(facing, 0.0), 14.0) * 0.1;

  color += uSunColor * glow * (1.0 - sun);
  color = mix(color, uSunColor, sun);
  gl_FragColor = vec4(color, 1.0);
}
`;

export class Sky {
  readonly mesh: THREE.Mesh;
  private readonly uZenith = { value: srgb(SKY_ZENITH) };
  private readonly uHorizon = { value: srgb(SKY_HORIZON) };

  constructor() {
    const material = new THREE.ShaderMaterial({
      name: 'LoamSky',
      uniforms: {
        uZenith: this.uZenith,
        uHorizon: this.uHorizon,
        uSunDir: { value: SUN_DIRECTION },
        uSunColor: { value: srgb(SUN_COLOR) },
      },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      side: THREE.BackSide,
      depthTest: false,
      depthWrite: false,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), material);
    this.mesh.scale.setScalar(900);
    // Drawn before everything else; later geometry simply paints over it.
    this.mesh.renderOrder = -1000;
    this.mesh.frustumCulled = false;
  }

  update(camera: THREE.Camera, underwater: boolean): void {
    this.mesh.position.copy(camera.position);
    this.uZenith.value.copy(srgb(underwater ? WATER_ZENITH : SKY_ZENITH));
    this.uHorizon.value.copy(srgb(underwater ? WATER_HORIZON : SKY_HORIZON));
  }
}
