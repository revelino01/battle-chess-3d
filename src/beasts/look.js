import { Color, Vector3 } from 'three';

/**
 * The baked material, plus the end of a piece: it stiffens to ice or ash and
 * then falls apart from the edges of a noise. `low` keeps the lower part of the
 * model, such as the tower, out of it.
 */
export function dress(rig, anisotropy, environment, low = -9) {
  const { material } = rig.mesh;
  const volcano = rig.army === 'volcano';
  for (const map of ['map', 'normalMap', 'roughnessMap', 'emissiveMap']) if (material[map]) material[map].anisotropy = anisotropy;
  material.emissive = new Color(0xffffff);
  material.emissiveIntensity = volcano ? 1.6 : 0.9;
  material.envMap = environment;
  material.envMapIntensity = volcano ? 1.7 : 0.85;
  material.normalScale.setScalar(1.1);
  material.aoMapIntensity = 0.85;
  const uniforms = {
    uTime: { value: 0 }, uStiff: { value: 0 }, uGone: { value: 0 }, uForeign: { value: 0 }, uWound: { value: new Vector3() }, uReach: { value: 0 },
    uRim: { value: new Color(volcano ? 0xff6a2a : 0x7fbfff).multiplyScalar(volcano ? 0.26 : 0.22) },
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vOwn;\nvarying vec3 vSpot;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvOwn = position;\nvSpot = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vOwn;
        varying vec3 vSpot;
        uniform float uTime;
        uniform vec3 uWound;
        uniform float uReach;
        uniform float uStiff;
        uniform float uGone;
        uniform float uForeign;
        uniform vec3 uRim;
        float gStiff;
        float gEdge;
        float hash3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float noise3(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        gStiff = 0.0;
        gEdge = 0.0;
        if (uStiff > 0.0 && (uForeign > 0.0 || vOwn.y > ${low.toFixed(2)})) {
          float grain = noise3(vOwn * 9.0) * 0.55 + noise3(vOwn * 31.0) * 0.30 + noise3(vOwn * 90.0) * 0.15;
          gStiff = smoothstep(grain - 0.12, grain + 0.12, uStiff * 1.25);
          if (uReach > 0.0) gStiff *= 1.0 - smoothstep(uReach - 0.14, uReach, distance(vSpot, uWound) + (grain - 0.5) * 0.30); // from the wound outwards
          float left = grain - uGone * 1.15 + 0.10;
          if (uGone > 0.0 && left < 0.0) discard;
          gEdge = uGone > 0.0 ? smoothstep(0.09, 0.0, left) : 0.0;
          float vein = 1.0 - smoothstep(0.0, 0.05, abs(noise3(vOwn * 6.0) - 0.5));
          vec3 ash = vec3(0.15, 0.142, 0.138) * (0.5 + grain), frost = mix(vec3(0.30, 0.55, 0.78), vec3(0.85, 0.94, 1.0), grain * 0.6 + vein * 0.5);
          if (uForeign > 0.0) diffuseColor.rgb = ${volcano ? 'mix(diffuseColor.rgb, frost * 0.55, gStiff * 0.92)' : 'mix(diffuseColor.rgb, ash * 0.42, gStiff * 0.96)'};
          else diffuseColor.rgb = ${volcano ? 'mix(diffuseColor.rgb, ash, gStiff * 0.94)' : 'mix(diffuseColor.rgb, frost, gStiff * 0.90)'};
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, uForeign > 0.0 ? ${volcano ? '0.16' : '0.97'} : ${volcano ? '0.97' : '0.14'}, gStiff);`)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - gStiff;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance *= 0.88 + 0.12 * sin(uTime * 2.1 + vOwn.y * 3.0 + vOwn.z * 4.0);
        totalEmissiveRadiance *= 1.0 - gStiff * (uForeign > 0.0 ? 0.97 : ${volcano ? '0.97' : '0.6'});
        vec3 warmEdge = vec3(1.6, 0.36, 0.05), coldEdge = vec3(0.35, 0.80, 1.25);
        totalEmissiveRadiance += (uForeign > 0.0 ? ${volcano ? 'coldEdge' : 'warmEdge'} : ${volcano ? 'warmEdge' : 'coldEdge'}) * gEdge;
        if (uForeign > 0.0) {
          ${volcano
    ? 'totalEmissiveRadiance += vec3(0.010, 0.045, 0.095) * gStiff;'
    : `float seam = 1.0 - smoothstep(0.0, 0.035, abs(noise3(vOwn * 4.0 + 2.0 * noise3(vOwn * 2.5)) - 0.5));
             totalEmissiveRadiance += vec3(1.3, 0.24, 0.03) * seam * gStiff * uForeign;`}
        }
        float grazing = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 4.0);
        totalEmissiveRadiance += uRim * grazing;`);
  };
  material.customProgramCacheKey = () => `beast-${rig.army}-${low}`;
  material.needsUpdate = true;
  /**
   * foreign: 0 for an end in its own element, up to 1 for a volcano that freezes or ice that burns to ash.
   * wound, reach: it has only come this far from where it was hit, in the world; without them it is everywhere.
   */
  rig.fate = ({ stiff = 0, gone = 0, foreign = 0, wound = null, reach = 0 } = {}) => {
    if (wound) uniforms.uWound.value.copy(wound);
    uniforms.uReach.value = wound ? reach : 0;
    uniforms.uStiff.value = stiff;
    uniforms.uForeign.value = foreign;
    uniforms.uGone.value = gone;
    rig.mesh.castShadow = gone < 0.6 || low > 0;
  };
  rig.glow = (time) => { uniforms.uTime.value = time; };
}

/** Lets a pawn that was hit fall apart into the air. */
export function fading(pawn) {
  const { material } = pawn.mesh;
  const gone = { value: 0 };
  const other = { value: 0 };
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (shader) => {
    before(shader);
    shader.uniforms.uGone = gone;
    shader.uniforms.uOther = other;
    shader.fragmentShader = shader.fragmentShader
      .replace('uniform float uTime;', 'uniform float uTime;\nuniform float uGone;\nuniform float uOther;\nfloat gRim = 0.0;')
      .replace('#include <alphatest_fragment>', `#include <alphatest_fragment>
        if (uGone > 0.0) {
          float left = noise3(vOwn * 13.0) * 0.6 + noise3(vOwn * 47.0) * 0.4 - uGone * 1.1 + 0.05;
          if (left < 0.0) discard;
          gRim = smoothstep(0.08, 0.0, left);
        }`)
      .replace('float grazing', `totalEmissiveRadiance += mix(${pawn.army === 'volcano' ? 'vec3(1.5, 0.34, 0.05), vec3(0.35, 0.80, 1.25)' : 'vec3(0.35, 0.80, 1.25), vec3(1.5, 0.34, 0.05)'}, uOther) * gRim;\n        float grazing`);
  };
  material.customProgramCacheKey = () => `beast-pawn-${pawn.army}`;
  material.needsUpdate = true;
  /** foreign: 1 when the edges glow in the colour of the other army. */
  pawn.fade = (k, foreign = 0) => {
    gone.value = k;
    other.value = foreign;
    pawn.mesh.castShadow = k < 0.6;
  };
}
