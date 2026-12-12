import { CanvasTexture, NearestFilter, NearestMipMapLinearFilter, ShaderMaterial } from 'three'

const atmosphere = `
  const vec3 mist = vec3(.84, .91, .98);
  const vec3 sun = normalize(vec3(.012, .265, -1.0));
  vec3 sky(vec3 ray) {
    float d = length(ray - sun);
    vec3 blue = mix(mist, vec3(.14, .61, .978), smoothstep(-.10, .43, ray.y));
    blue = mix(blue, vec3(.10, .36, .78), smoothstep(.38, .99, ray.y));
    return mix(blue, vec3(1., .935, .713), .86 * exp(-4.6*d));
  }
`

export function skyMaterial() {
  return new ShaderMaterial({
    depthWrite: false,
    vertexShader: `
      varying vec3 direction;
      void main() {
        direction = position;
        gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
        gl_Position.z = gl_Position.w;
      }
    `,
    fragmentShader: `
      varying vec3 direction;
      ${atmosphere}
      void main() {
        vec3 ray = normalize(direction);
        vec2 delta = abs(ray.xy - sun.xy);
        float square = max(delta.x, delta.y);
        vec3 glow = vec3(1., .985, .827);
        vec3 color = sky(ray);
        if (ray.z < 0.) {
          color += glow * .26 * exp(-12.*length(ray-sun));
          color = mix(color, glow, .11 * step(square, .101) + .12 * step(square, .077));
          color = mix(color, glow, 1.-smoothstep(.044,.046,square));
        }
        gl_FragColor = vec4(color, 1.);
      }
    `,
  })
}

export function terrainMaterial(atlas: HTMLCanvasElement) {
  const map = new CanvasTexture(atlas)
  map.magFilter = NearestFilter
  map.minFilter = NearestMipMapLinearFilter
  return new ShaderMaterial({
    uniforms: { atlas: { value: map }, far: { value: 120 }, time: { value: 0 }, underwater: { value: false } },
    vertexShader: `
      attribute vec4 tint;
      varying vec4 shade;
      varying vec3 point;
      varying vec2 coords;
      void main() {
        point = position;
        coords = uv;
        shade = tint;
        gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: `
      uniform sampler2D atlas;
      uniform float far, time;
      uniform bool underwater;
      varying vec4 shade;
      varying vec3 point;
      varying vec2 coords;
      ${atmosphere}
      float rand(vec2 p) {
        vec3 p3 = fract(p.xyx * .1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }
      vec3 lake(vec3 ray) {
        vec2 p = point.xz;
        float wave = rand(floor(p * vec2(1.6, 7.) + vec2(time * .54, 0.)));
        float ripple = sin(p.x * 1.5 + time) + sin(p.y * 3.8 - time*.7);
        float deep = smoothstep(.6, 5.8, shade.w + ripple * .28);
        vec3 color = mix(vec3(.27,.892,.782), vec3(.05,.54,.798), deep);
        color *= mix(vec3(1.), shade.rgb, .64);
        color += (wave - .5) * .069 + ripple * .014;
        float path = exp(-abs(ray.x - sun.x) * 6.);
        color = mix(color, vec3(.86,.969,1.), .29*path + pow(1.-abs(ray.y), 5.)*.54);
        if (wave + ripple * .025 + path * .11 > 1.042) color += .6;
        if (shade.w < 1.1 && shade.r < .90 + ripple * .035) color += .24;
        return color;
      }
      void main() {
        vec4 texel = texture2D(atlas, coords);
        if (texel.a < .39) discard;
        vec3 relative = point - cameraPosition;
        vec3 ray = normalize(relative);
        vec3 color = texel.rgb * shade.rgb;
        color.b += .073 * (1. - shade.r);
        if (shade.w > .5) color = lake(ray);
        float dist = length(relative);
        float fog = dist / far;
        color = (color - .44) * 1.10 + .47;
        color = mix(color, vec3(.53,.714,.945), .54 * smoothstep(.1, .85, fog));
        color = mix(color, sky(ray), smoothstep(.67, 1., fog));
        if (underwater) color = mix(color, vec3(.036,.48,.62), smoothstep(-6., 17., dist));
        gl_FragColor = vec4(color, 1.);
      }
    `,
  })
}
