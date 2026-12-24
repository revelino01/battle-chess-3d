import { Color, Vector3 } from 'three';

/**
 * The baked material, plus the way a fighter is marked by the final blow:
 * frost and dying embers for one, char and glowing cracks for the other.
 */
export function dress(pawn, anisotropy, environment) {
  const { material } = pawn.mesh;
  const volcano = pawn.army === 'volcano';
  for (const map of ['map', 'normalMap', 'roughnessMap', 'emissiveMap']) if (material[map]) material[map].anisotropy = anisotropy;
  material.emissive = new Color(0xffffff);
  material.emissiveIntensity = volcano ? 1.7 : 0.8;
  material.envMap = environment;
  material.envMapIntensity = volcano ? 1.15 : 0.62;
  material.normalScale.setScalar(1.15);
  material.aoMapIntensity = 0.9;
  const uniforms = {
    uTime: { value: 0 }, uWound: { value: new Vector3(0, -9, 0) }, uSpread: { value: 0 },
    uRim: { value: new Color(volcano ? 0xff6a2a : 0x7fbfff).multiplyScalar(volcano ? 0.30 : 0.26) },
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSpot;\nvarying vec3 vOwn;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvSpot = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvOwn = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vSpot;
        varying vec3 vOwn;
        uniform float uTime;
        uniform vec3 uWound;
        uniform float uSpread;
        uniform vec3 uRim;
        float gMark;
        float gEdge;
        float hash3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float noise3(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        gMark = 0.0;
        gEdge = 0.0;
        if (uSpread > 0.0) {
          float rough3 = noise3(vOwn * 19.0) * 0.4 + noise3(vOwn * 63.0) * 0.3 + noise3(vOwn * 210.0) * 0.3;
          float d = distance(vSpot, uWound) + (rough3 - 0.5) * 0.34;
          gMark = smoothstep(uSpread, uSpread - 0.16, d);
          gEdge = gMark * smoothstep(uSpread - 0.30, uSpread - 0.05, d);
          ${volcano
    ? 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.17, 0.33, 0.52) * (0.45 + 0.9 * rough3), gMark * (0.50 + 0.40 * smoothstep(0.35, 0.70, rough3)));'
    : 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.018, 0.013, 0.012), gMark * (0.55 + 0.40 * smoothstep(0.35, 0.6, rough3)));'}
        }`)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - 0.7 * gMark;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        ${volcano
    ? `totalEmissiveRadiance *= 0.86 + 0.14 * sin(uTime * 2.1 + vOwn.y * 7.0 + vOwn.x * 5.0);
           totalEmissiveRadiance *= (1.0 - 0.96 * gMark) * (1.0 - 0.8 * smoothstep(0.5, 1.2, uSpread));
           totalEmissiveRadiance += vec3(0.20, 0.55, 1.0) * gEdge * 0.55 + vec3(0.010, 0.040, 0.085) * gMark;`
    : `totalEmissiveRadiance *= 1.0 - 0.9 * gMark;
           if (uSpread > 0.0) {
             float vein = 1.0 - smoothstep(0.0, 0.040, abs(noise3(vOwn * 11.0 + 3.0 * noise3(vOwn * 6.0)) - 0.5));
             totalEmissiveRadiance += vec3(1.0, 0.20, 0.03) * (gEdge * 1.4 + vein * gMark * 1.9 * (1.0 - 0.7 * smoothstep(0.8, 1.25, uSpread)) * (0.7 + 0.3 * sin(uTime * 4.0 + vOwn.y * 20.0)));
           }`}
        float grazing = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 4.0);
        totalEmissiveRadiance += uRim * grazing;`);
  };
  // Both fighters share the text of this function, so the shader needs its own name.
  material.customProgramCacheKey = () => `duel-${pawn.army}`;
  material.needsUpdate = true;
  pawn.mark = (at, spread) => {
    if (at) uniforms.uWound.value.copy(at);
    uniforms.uSpread.value = spread;
  };
  pawn.glow = (time) => { uniforms.uTime.value = time; };
  material.userData.glow = pawn.glow;
}
