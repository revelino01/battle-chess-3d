// What the drawn effects have in common: noise, ways to mix light and cover, and small things in the air.
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, CustomBlending, OneFactor, OneMinusSrcAlphaFactor, Points, ShaderMaterial } from 'three';

export const NOISE = `
  float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z); }`;
export const DONE = '#include <tonemapping_fragment>\n#include <colorspace_fragment>';
/** The same where light and cover are mixed: the screen's curve is for the colour alone, not for how much of it there is. */
export const MIXED = `float lid = clamp(max(gl_FragColor.a, 0.8 * max(gl_FragColor.r, gl_FragColor.g)), 0.2, 1.0);
      gl_FragColor.rgb /= lid;
      ${DONE}
      gl_FragColor.rgb *= lid;`;
/** Light that is added and dirt that covers, in one material: alpha says how much is covered. */
export const BOTH = { transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor };
export const GLOW = { transparent: true, depthWrite: false, blending: AdditiveBlending };

/** Small things in the air. Each knows when it begins, where, and how it moves; the graphics card does the rest. */
export const moteMaterial = () => new ShaderMaterial({
  ...BOTH,
  uniforms: { uTime: { value: 0 }, uPixels: { value: 800 }, uUnit: { value: 1 } },
  vertexShader: `attribute vec4 birth; attribute vec4 move; attribute vec4 paint; uniform float uTime, uPixels, uUnit; varying vec4 vPaint; varying float vSoft;
    void main() {
      float age = uTime - birth.x, k = age / birth.y;
      if (k < 0.0 || k > 1.0) { gl_Position = vec4(0.0, 0.0, 9.0, 1.0); gl_PointSize = 0.0; return; }
      float drag = (1.0 - exp(-3.0 * age)) / 3.0;
      vec3 p = position + move.xyz * drag + vec3(0.0, move.w * age * age * 0.5, 0.0);
      p.y = max(p.y, 0.015);
      vec4 v = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * v;
      vSoft = birth.w;
      float size = birth.z * uUnit * (birth.w > 0.5 ? 0.45 + 1.1 * sqrt(k) : 1.0 - 0.7 * k);
      gl_PointSize = min(size * uPixels * projectionMatrix[1][1] * 0.5 / max(0.2, -v.z), uPixels * 0.4);
      vPaint = vec4(paint.rgb * smoothstep(1.0, 0.5, k), paint.a * (birth.w > 0.5 ? (1.0 - k) * smoothstep(0.0, 0.12, k) : smoothstep(1.0, 0.7, k)));
    }`,
  fragmentShader: `varying vec4 vPaint; varying float vSoft;
    void main() {
      float d = length(gl_PointCoord - 0.5) * 2.0;
      float a = vSoft > 0.5 ? smoothstep(1.0, 0.1, d) : smoothstep(1.0, 0.35, d);
      // A spark only adds light; smoke and ash also cover what is behind them.
      gl_FragColor = vec4(vPaint.rgb * a * (vSoft > 0.5 ? vPaint.a : 1.0), vSoft > 0.5 ? a * vPaint.a : a * vPaint.a);
      ${MIXED}
    }`,
});

/**
 * A fixed number of motes. All of them are written once, when an effect starts; after that only the
 * time changes. So any moment can be shown, and nothing has to be cleaned up.
 */
export class Motes extends Points {
  constructor(count) {
    const g = new BufferGeometry();
    for (const [name, n] of [['position', 3], ['birth', 4], ['move', 4], ['paint', 4]]) g.setAttribute(name, new BufferAttribute(new Float32Array(count * n), n));
    super(g, moteMaterial());
    Object.assign(this, { count, used: 0, share: 1, unit: 1, frustumCulled: false });
  }

  begin(unit = 1) {
    this.used = 0;
    this.unit = unit;
    this.material.uniforms.uUnit.value = unit;
  }

  /**
   * at, v: Vector3 in the world, v in squares a second; soft: 1 for smoke and mist, 0 for a spark;
   * fall: how it speeds up (down is negative); cover: how much it hides. With fewer particles some are left out.
   */
  add(at, { t, life, size, soft = 0, v = null, fall = 0, color, power = 1, cover = 0 }) {
    if (this.used >= this.count) return;
    this.skip = ((this.skip ?? 0) + this.share) % 1;
    if (this.share < 1 && this.skip >= this.share) return;
    const { position, birth, move, paint } = this.geometry.attributes;
    const n = this.used++;
    tint.set(color).multiplyScalar(power);
    position.setXYZ(n, at.x, at.y, at.z);
    birth.setXYZW(n, t, life, size, soft);
    move.setXYZW(n, (v?.x ?? 0) * this.unit, (v?.y ?? 0) * this.unit, (v?.z ?? 0) * this.unit, fall * this.unit);
    paint.setXYZW(n, tint.r, tint.g, tint.b, cover);
  }

  end() {
    for (const attribute of Object.values(this.geometry.attributes)) attribute.needsUpdate = true;
    this.geometry.setDrawRange(0, this.used);
  }

  show(t) {
    this.material.uniforms.uTime.value = t;
  }

  resize(pixels) {
    this.material.uniforms.uPixels.value = pixels;
  }
}
const tint = new Color();
