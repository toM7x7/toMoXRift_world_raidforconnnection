/**
 * 積み上がる雲。こぶの集まりを計算で 4 種類焼き（R＝光の当たり、G＝かげり、B＝薄いふち、A＝濃さ）、
 * 板に貼って何枚も重ねる。色は貼る側のシェーダーが決めるので、雷雲にも夜明けの雲にも使える。
 */
import { BufferGeometry, Color, DataTexture, DoubleSide, Float32BufferAttribute, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, ShaderMaterial, type IUniform } from 'three'
import { rng } from './Architecture'

const S = 256
let atlas: DataTexture | null = null
export function cloudAtlas() {
  if (atlas) return atlas
  const N = S * 2, data = new Uint8Array(N * N * 4), rand = rng(61)
  const grid = Float32Array.from({ length: 65536 }, () => rand())
  const vn = (x: number, y: number) => {
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v)
    const g = (a: number, b: number) => grid[((b & 255) << 8) | (a & 255)]
    return (g(i, j) * (1 - s) + g(i + 1, j) * s) * (1 - t) + (g(i, j + 1) * (1 - s) + g(i + 1, j + 1) * s) * t
  }
  const fb = (x: number, y: number) => 0.52 * vn(x, y) + 0.27 * vn(x * 2.1 + 9, y * 2.1) + 0.14 * vn(x * 4.3, y * 4.3 + 5) + 0.07 * vn(x * 8.7 + 3, y * 8.7)
  for (let k = 0; k < 4; k++) {
    // こぶ：下は横に広く、上へ行くほど細かく積む
    const balls: [number, number, number, number][] = []
    const peaks = k === 1 ? [[-0.42, 0.5], [0.3, 0.72]] : k === 2 ? [[0.02, 0.9]] : k === 3 ? [[-0.5, 0.32], [0, 0.42], [0.5, 0.3]] : [[-0.18, 0.8], [0.45, 0.46]]
    for (let i = 0; i < 15; i++) balls.push([(rand() - 0.5) * 1.5, -0.5 + rand() * 0.18, 0.13 + rand() * 0.12, rand() * 0.2])
    for (const [px, h] of peaks) for (let i = 0; i < 26; i++) {
      const t = Math.pow(rand(), 0.8), y = -0.55 + t * (h + 0.35), w = 0.36 * (1 - t * 0.72)
      balls.push([px + (rand() - 0.5) * 2 * w, y, (0.06 + rand() * 0.13) * (1.25 - 0.5 * t), rand() * 0.35])
    }
    const ox = (k & 1) * S, oy = (k >> 1) * S
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const u = (i / S) * 2 - 1, v = (j / S) * 2 - 1
      const w = 0.075, x = u + (fb(u * 5 + k * 20, v * 5) - 0.5) * w * 2.4, y = v + (fb(u * 5 + 50, v * 5 + k * 9) - 0.5) * w * 2.4
      let z = -9, nx = 0, ny = 0, nz = 1, den = 0
      for (const [cx, cy, r, d] of balls) {
        const dx = x - cx, dy = y - cy, q = dx * dx + dy * dy
        if (q > r * r * 1.5) continue
        den += Math.max(0, 1 - q / (r * r * 1.5))
        if (q >= r * r) continue
        const h = Math.sqrt(r * r - q), zz = h + d
        if (zz > z) { z = zz; nx = dx / r; ny = dy / r; nz = h / r }
      }
      const e = fb(x * 11, y * 11 + k * 7), f = fb(x * 24 + 4, y * 24)
      nx += (e - 0.5) * 0.9; ny += (f - 0.5) * 0.9
      const l = Math.hypot(nx, ny, nz) || 1
      const lit = z > -9 ? Math.max(0, Math.min(1, 0.36 + 0.62 * ((nx * -0.42 + ny * 0.78 + nz * 0.34) / l))) : 0.62
      const up = Math.max(0, Math.min(1, (v + 0.62) / 1.25))
      const a = Math.max(0, Math.min(1, (den - 0.12 - 0.5 * (e - 0.35)) * 1.7)) * Math.max(0, Math.min(1, (v + 0.86 + (e - 0.5) * 0.3) * 3.2)) * Math.max(0, Math.min(1, (0.99 - Math.abs(u)) * 6))
      const o = ((oy + j) * N + ox + i) * 4
      data[o] = 255 * (lit * (0.55 + 0.45 * up)); data[o + 1] = 255 * Math.min(1, 0.35 + 0.65 * up + (f - 0.5) * 0.3); data[o + 2] = 255 * Math.max(0, 1 - Math.min(1, den * 0.9)); data[o + 3] = 255 * a
    }
  }
  atlas = new DataTexture(data, N, N, RGBAFormat)
  atlas.magFilter = LinearFilter; atlas.minFilter = LinearMipmapLinearFilter; atlas.generateMipmaps = true; atlas.needsUpdate = true
  return atlas
}

export interface Puff { x: number; y: number; z: number; w: number; h: number; k: number; tint?: number }
/** 板の束。奥から順に並べて渡す */
export function cloudGeometry(list: Puff[]) {
  const pos: number[] = [], q: number[] = [], size: number[] = [], kind: number[] = []
  for (const p of list) for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { pos.push(p.x, p.y, p.z); q.push(a, b); size.push(p.w, p.h); kind.push(p.k, p.tint ?? 0) }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('q', new Float32BufferAttribute(q, 2))
  g.setAttribute('size', new Float32BufferAttribute(size, 2)); g.setAttribute('kind', new Float32BufferAttribute(kind, 2))
  return g
}
/**
 * dark・lit・rim＝かげ・日なた・薄いふちの色、haze＝遠くで溶けこむ色。
 * rise を渡すと、ステージの波に合わせてせり上がる。
 */
export function cloudMaterial(c: { dark: string; lit: string; rim: string; haze: string; hazeAt: [number, number]; flash?: string; /** 縁をぼかす度合い（読む絵の段を下げる） */ soft?: number }, uniforms: Record<string, IUniform>, rise = false) {
  return new ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false, side: DoubleSide,
    uniforms: { ...uniforms, uMap: { value: cloudAtlas() }, uDark: { value: new Color(c.dark) }, uLit: { value: new Color(c.lit) }, uRim: { value: new Color(c.rim) }, uHaze: { value: new Color(c.haze) }, uFl: { value: new Color(c.flash ?? '#000') }, uFade: { value: 1 } },
    vertexShader: `attribute vec2 q,size,kind;uniform float uT;${rise ? 'uniform float uWave;uniform vec2 uFrom;' : ''}varying vec2 vU;varying vec4 vC;varying float vD,vR;
      void main(){vec3 w=(modelMatrix*vec4(position,1.)).xyz;w.x+=.6*sin(uT*.05+position.z);
        ${rise ? 'float e=clamp((uWave-length(position.xz-uFrom)*.7)/12.,0.,1.);e=1.-pow(1.-e,3.);w.y-=(1.-e)*14.;vR=e;' : 'vR=1.;'}
        vec3 f=cameraPosition-w;f.y*=.25;f=normalize(f);vec3 r=normalize(cross(vec3(0.,1.,0.),f)),u=cross(f,r);
        vec2 s=q*size*(1.+.025*sin(uT*.11+position.x));w+=r*s.x+u*s.y;
        vU=(vec2(mod(kind.x,2.),floor(kind.x*.5))+.004+.992*(q*.5+.5))*.5;vC=vec4(kind.y,q,position.x);vD=length(w-cameraPosition);gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`,
    fragmentShader: `uniform sampler2D uMap;uniform vec3 uDark,uLit,uRim,uHaze,uFl;uniform float uFade,uT${uniforms.uFlash ? ',uFlash' : ''};varying vec2 vU;varying vec4 vC;varying float vD,vR;
      void main(){vec4 t=texture2D(uMap,vU,${(c.soft ?? 0).toFixed(1)});float a=t.a*uFade*vR*smoothstep(1.5,7.,vD);if(a<.01)discard;
        vec3 c=mix(uDark,uLit,clamp(t.r*1.12*(.6+.4*t.g)+vC.x,0.,1.));c=mix(c,uRim,t.b*.55*t.g);
        ${uniforms.uFlash ? 'c+=uFl*uFlash*(1.15-t.g)*(.35+.65*step(.5,fract(vC.w*3.7+floor(uT)*.37)));' : ''}
        c=mix(c,uHaze,smoothstep(${c.hazeAt[0].toFixed(1)},${c.hazeAt[1].toFixed(1)},vD)*.82);gl_FragColor=vec4(c,a);
        #include <colorspace_fragment>
      }`,
  })
}
