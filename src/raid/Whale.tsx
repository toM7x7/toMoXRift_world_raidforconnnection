/**
 * 空のレイドの相手「クラウドくじら」。受付AI がデータを雲の上へ移すために雇った運び役。
 * 全長 約 27m、鼻先が +z。背に 3 台のサーバーラックを背負い、胴を橙の帯で締めている。
 * 泳ぎは頂点シェーダーで背骨をしならせ、背中の荷物は同じ式で乗せる。
 */
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import {
  BoxGeometry, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, MeshBasicMaterial, MeshStandardMaterial, SRGBColorSpace, SphereGeometry,
  TorusGeometry, Vector3, type Group, type IUniform, type Mesh, type Object3D,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { rng } from './Architecture'
import { NOISE, useStudio } from './fx'
import { makeCanvas } from './text'

// ───────── 断面。z ごとの 中心の高さ・横幅・上・下 ─────────
const CUT: [z: number, cy: number, w: number, up: number, down: number][] = [
  [12.6, -0.36, 0.02, 0.02, 0.02], [12.52, -0.36, 0.62, 0.36, 0.4], [12.2, -0.35, 1.32, 0.76, 0.9], [11.6, -0.3, 2.05, 1.25, 1.5], [10.2, -0.2, 2.95, 1.85, 2.3], [8, 0, 3.65, 2.45, 3.1], [5, 0.1, 4.05, 2.95, 3.65],
  [1.5, 0.1, 4, 3.1, 3.6], [-2, 0.15, 3.5, 2.9, 3], [-5.5, 0.35, 2.65, 2.3, 2.1], [-8.5, 0.55, 1.75, 1.6, 1.35], [-11, 0.7, 1.05, 1.05, 0.85], [-12.8, 0.78, 0.55, 0.72, 0.6], [-13.6, 0.8, 0.02, 0.3, 0.3],
]
const cubic = (a: number, b: number, c: number, d: number, t: number) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
export function cutAt(z: number): [cy: number, w: number, up: number, down: number] {
  let i = CUT.findIndex((c, k) => k > 0 && c[0] <= z)
  if (i < 0) i = CUT.length - 1
  const t = (CUT[i - 1][0] - z) / (CUT[i - 1][0] - CUT[i][0]), at = (k: number) => CUT[Math.min(CUT.length - 1, Math.max(0, k))]
  return [1, 2, 3, 4].map((j) => cubic(at(i - 2)[j], at(i - 1)[j], at(i)[j], at(i + 1)[j], Math.min(1, Math.max(0, t)))) as [number, number, number, number]
}
/** a＝0 が右、π/2 が上 */
function skin(z: number, a: number, out = 0): [number, number, number] {
  const [cy, w, up, down] = cutAt(z), c = Math.cos(a), s = Math.sin(a)
  const px = Math.sign(c) * Math.pow(Math.abs(c), 0.9), py = Math.sign(s) * Math.pow(Math.abs(s), s > 0 ? 0.94 : 0.86)
  return [px * (w + out), cy + py * ((s > 0 ? up : down) + out), z]
}
/** 背骨のしなり（シェーダーと同じ式） */
export const bend = (z: number, t: number, amp: number) => amp * (0.12 + 1.75 * Math.pow(Math.max(0, (6 - z) / 19), 1.7)) * Math.sin(z * 0.2 + t * 1.25)
const BEND = `float bendAt(float z){return uAmp*(.12+1.75*pow(max(0.,(6.-z)/19.),1.7))*sin(z*.2+uSwim*1.25);}`

/** 近すぎるときは、全身を同じ割合で網目に抜き、向こうの予告が見えるようにする */
// 見ている人に近すぎるときは、ふちの線だけ残して抜く。技の予告が、くじらの向こうに見える
const NEAR = `\nif(uNear>.01){float nr=1.-abs(dot(normalize(vNormal),normalize(vViewPosition)));if(nr<.9*uNear)discard;}`
const NEAR_FLAT = '\nif(uNear>.4)discard;'

function body() {
  const NZ = 150, NA = 72, pos: number[] = [], uv: number[] = [], idx: number[] = []
  for (let i = 0; i <= NZ; i++) {
    const u = i / NZ, z = 12.6 - (u < 0.24 ? 2.6 * (u / 0.24) ** 2 : 2.6 + 23.6 * ((u - 0.24) / 0.76))
    for (let j = 0; j <= NA; j++) {
      const a = (j / NA) * Math.PI * 2 - Math.PI / 2
      let [x, y] = skin(z, a)
      const s = Math.sin(a), low = Math.max(0, Math.min(1, (-s - 0.22) * 3)) * Math.max(0, Math.min(1, (z + 3.5) / 4)) * Math.max(0, Math.min(1, (11.6 - z) / 1.6))
      // のどのひだ
      const g = Math.pow(0.5 + 0.5 * Math.cos(a * 34), 2.2) * 0.15 * low
      const r = Math.hypot(x, y) || 1; x -= (x / r) * g; y -= (y / r) * g
      // 口の合わせ目：鼻先から目の下へ
      const jaw = -0.36 - 0.055 * (12 - z) + 0.012 * (12 - z) ** 2, m = Math.exp(-(((y - jaw) / 0.085) ** 2)) * Math.max(0, Math.min(1, (z - 5.2) / 1.2))
      x -= Math.sign(x) * m * 0.13
      pos.push(x, y, z); uv.push(j / NA, z)
    }
  }
  for (let i = 0; i < NZ; i++) for (let j = 0; j < NA; j++) { const p = i * (NA + 1) + j, q = p + NA + 1; idx.push(p, q, p + 1, p + 1, q, q + 1) }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals()
  // 継ぎ目の法線をそろえる
  const n = g.getAttribute('normal')
  for (let i = 0; i <= NZ; i++) { const p = i * (NA + 1), q = p + NA, v = new Vector3(n.getX(p) + n.getX(q), n.getY(p) + n.getY(q), n.getZ(p) + n.getZ(q)).normalize(); n.setXYZ(p, v.x, v.y, v.z); n.setXYZ(q, v.x, v.y, v.z) }
  return g
}
/** ひれ。x が付け根から先、z が前後 */
function fin(len: number, root: number, tip: number, sweep: number, thick: number, droop: number, notch = 0) {
  const NS = 26, NC = 18, pos: number[] = [], idx: number[] = [], uv: number[] = []
  for (let i = 0; i <= NS; i++) {
    const s = i / NS, end = Math.sqrt(Math.max(0, 1 - Math.pow(s, 7))), chord = (root + (tip - root) * Math.pow(s, 0.8)) * end + 0.02, x = s * len
    const lead = root / 2 - sweep * Math.pow(s, 1.35) + 0.1 * Math.sin(s * 26) * s * (1 - s)
    for (let j = 0; j <= NC * 2; j++) {
      const top = j <= NC, c = top ? j / NC : 2 - j / NC, h = thick * (1 - 0.8 * s) * end * 2.4 * Math.sqrt(c) * (1 - c) * (1.1 - c * 0.4)
      pos.push(x, droop * s * s + (top ? h : -h * 0.7), lead - c * chord - notch * Math.pow(c, 3) * Math.sin(Math.min(1, s * 1.15) * Math.PI) * -0.4 * chord)
      uv.push(s, c)
    }
  }
  const W = NC * 2 + 1
  for (let i = 0; i < NS; i++) for (let j = 0; j < NC * 2; j++) { const p = i * W + j, q = p + W; idx.push(p, q, p + 1, p + 1, q, q + 1) }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals()
  return g
}
/** 胴を巻く帯 */
function strap(z0: number, width: number, side: number) {
  const N = 40, pos: number[] = [], idx: number[] = []
  const rows = [[-0.5, -0.24], [-0.5, 0.075], [0.5, 0.075], [0.5, -0.24]] // 内側は、のどのひだの底より深く沈める
  for (const [dz, out] of rows) for (let j = 0; j <= N; j++) pos.push(...skin(z0 + dz * width, (side > 0 ? -0.5 : 0.5) * Math.PI + (j / N) * Math.PI, out))
  for (let r = 0; r < 3; r++) for (let j = 0; j < N; j++) { const p = r * (N + 1) + j, q = p + N + 1; idx.push(p, p + 1, q, p + 1, q + 1, q) }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals()
  const n = g.getAttribute('normal'), at = g.getAttribute('position'), cy = cutAt(z0)[0]
  // 縁の丸みは要らない。外側の 2 列だけ外向きの法線にそろえる
  for (let i = 0; i < n.count; i++) { const l = Math.hypot(at.getX(i), at.getY(i) - cy) || 1; n.setXYZ(i, at.getX(i) / l, (at.getY(i) - cy) / l, Math.sign(at.getZ(i) - z0) * 0.25) }
  return g
}

/** ラックの前面：引き出しと明かり */
function rackTexture(seed: number) {
  const { g, c } = makeCanvas(512, 512), rand = rng(seed)
  g.fillStyle = '#10182e'; g.fillRect(0, 0, 512, 512)
  const lit = makeCanvas(512, 512); lit.g.fillStyle = '#000'; lit.g.fillRect(0, 0, 512, 512)
  for (let i = 0; i < 9; i++) {
    const y = 16 + i * 54.5
    const grad = g.createLinearGradient(0, y, 0, y + 46); grad.addColorStop(0, '#33436f'); grad.addColorStop(0.14, '#1d2947'); grad.addColorStop(1, '#131c35')
    g.fillStyle = grad; g.beginPath(); g.roundRect(16, y, 480, 46, 7); g.fill()
    g.fillStyle = '#070c1a'; for (let k = 0; k < 14; k++) { g.beginPath(); g.roundRect(150 + k * 17, y + 11, 9, 24, 4); g.fill() }
    g.fillStyle = '#d9a441'; g.fillRect(26, y + 12, 8, 22); g.fillRect(478, y + 12, 8, 22)
    for (let k = 0; k < 5; k++) { const on = rand() > 0.24, col = rand() < 0.16 ? '#ff7a3a' : rand() < 0.3 ? '#ffe08a' : '#4dffe0'; for (const q of [g, lit.g]) { q.fillStyle = on ? col : '#0c1428'; q.beginPath(); q.arc(56 + k * 19, y + 23, 6, 0, 7); q.fill() } }
    for (const q of [g, lit.g]) { q.fillStyle = '#2ee6ff'; q.fillRect(404, y + 19, 12 + rand() * 48, 8) }
  }
  const map = new CanvasTexture(c), em = new CanvasTexture(lit.c)
  map.colorSpace = em.colorSpace = SRGBColorSpace; map.anisotropy = 8
  return { map, em }
}
export const RACK_Z = [6.1, 1.2, -3.8] as const
const RACK_S = [0.9, 1.12, 0.84] as const

export interface WhaleState { t: number; amp: number; roll: number; hurt: number; down: number; blink: number; gone: [boolean, boolean, boolean]; lights: number; /** 見ている人に近すぎるとき、ふちの線だけ残して抜く（0〜1） */ near: number; /** 勝ってからの秒（-1＝まだ） */ free: number }
export const whaleRest = (): WhaleState => ({ t: 0, amp: 1, roll: 0, hurt: 0, down: 0, blink: 0, gone: [false, false, false], lights: 1, near: 0, free: -1 })

function build() {
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, rx = 0) => { const g = new BoxGeometry(w, h, d); g.rotateX(rx); g.translate(x, y, z); return g }
  const frame = mergeGeometries([
    ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => box(0.16, 2.5, 0.16, sx * 1.42, 1.2, sz * 0.98))),
    ...[0.02, 2.42].flatMap((y) => [...[-1, 1].map((s) => box(3, 0.16, 0.16, 0, y, s * 0.98)), ...[-1, 1].map((s) => box(0.16, 0.16, 2.1, s * 1.42, y, 0))]),
  ])!
  const fan = mergeGeometries([new TorusGeometry(0.62, 0.1, 10, 28).rotateX(Math.PI / 2), ...[0, 1, 2, 3, 4].map((i) => box(0.5, 0.05, 0.22, 0.32, 0, 0, 0.5).rotateY((i / 5) * 6.283))])!
  const foot = mergeGeometries([box(3.3, 0.22, 2.4, 0, -0.12, 0), box(2.6, 0.5, 1.9, 0, -0.42, 0)])!
  const ember = (() => { const r = rng(12), l: BufferGeometry[] = []; for (let i = 0; i < 9; i++) l.push(box(0.09 + r() * 0.12, 0.07, 0.09 + r() * 0.12, (r() - 0.5) * 2.4, 0.12 + r() * 0.22, (r() - 0.5) * 1.6, r())); return mergeGeometries(l)! })()
  const stub = (() => { const r = rng(9), l: BufferGeometry[] = []; for (let i = 0; i < 13; i++) { const c = i < 4 ? [[-1.4, -0.95], [1.4, -0.95], [-1.4, 0.95], [1.4, 0.95]][i] : [(r() - 0.5) * 2.4, (r() - 0.5) * 1.5]; l.push(i < 4 ? box(0.16, 0.5 + r() * 0.9, 0.16, c[0], 0.3, c[1], (r() - 0.5) * 0.5) : box(0.7 + r() * 1.1, 0.07, 0.4 + r() * 0.5, c[0], 0.06 + r() * 0.35, c[1], (r() - 0.5) * 1.1)) }; return mergeGeometries(l)! })()
  return {
    body: body(), flipper: fin(6.2, 2.7, 0.85, 3.1, 0.34, -1.1), fluke: fin(5.2, 2.9, 0.5, 2.7, 0.26, 0.25, 0.5), dorsal: fin(1.5, 2, 0.4, 1.6, 0.24, 0),
    // 左右に分けて作る。勝つと、腹の下で留め具が外れて左右へ開く
    straps: RACK_Z.flatMap((z, i) => [1, -1].map((d) => mergeGeometries([strap(z - 0.62 * RACK_S[i], 0.32, d), strap(z + 0.62 * RACK_S[i], 0.32, d)])!)),
    shell: new BoxGeometry(2.72, 2.32, 1.86), frame, fan, foot, stub, ember,
    eye: new SphereGeometry(0.44, 28, 20), lid: new SphereGeometry(0.49, 28, 14, 0, 6.2832, 0, Math.PI * 0.5), shine: new SphereGeometry(0.11, 12, 8), socket: new TorusGeometry(0.47, 0.085, 10, 30),
    smile: new TorusGeometry(0.25, 0.045, 8, 24, Math.PI),
    hat: mergeGeometries([new CylinderGeometry(0.98, 0.9, 0.62, 40).translate(0, 0.31, 0), new CylinderGeometry(1.08, 0.98, 0.22, 40).translate(0, 0.72, 0)])!,
    band: new CylinderGeometry(0.945, 0.92, 0.17, 40, 1, true).translate(0, 0.17, 0), badge: new CylinderGeometry(0.2, 0.2, 0.1, 6).rotateX(Math.PI / 2).translate(0, 0.42, 0.95),
  }
}

const step = (x: number, a: number, b: number) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k) }
/** drive が毎コマ、泳ぎ・壊れた所・まばたきを書く。spots はラックのワールド位置を返す */
export function Whale({ drive, spots }: { drive: (s: WhaleState, dt: number) => void; spots?: (i: number, p: Vector3, root: Object3D) => void }) {
  const env = useStudio()
  const geo = useMemo(build, [])
  const tex = useMemo(() => [3, 14, 27].map(rackTexture), [])
  const u = useMemo<Record<string, IUniform>>(() => ({ uSwim: { value: 0 }, uAmp: { value: 1 }, uHurt: { value: 0 }, uLight: { value: 1 }, uNear: { value: 0 } }), [])
  const mat = useMemo(() => {
    const swim = (m: MeshStandardMaterial, color: string, inBody = true) => {
      // three は関数の文字が同じだと同じシェーダーを使い回す。色ごとに分ける
      m.customProgramCacheKey = () => color + inBody
      m.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, u)
        s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform float uSwim,uAmp;varying vec3 vL;varying vec3 vLN;${BEND}`)
          .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\nvLN=objectNormal;${inBody ? 'float bd=(bendAt(position.z+.1)-bendAt(position.z-.1))*5.;objectNormal=normalize(vec3(objectNormal.x,objectNormal.y+0.*bd,objectNormal.z-bd*objectNormal.y));' : ''}`)
          .replace('#include <begin_vertex>', `#include <begin_vertex>\nvL=position;${inBody ? 'transformed.y+=bendAt(position.z);' : ''}`)
        s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uHurt,uSwim,uLight,uNear;varying vec3 vL,vLN;${NOISE}`).replace('#include <color_fragment>', color + (color.includes('float ln=') ? NEAR : NEAR_FLAT))
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vec3(1.,.42,.2)*uHurt*.45;')
      }
      return m
    }
    const thin = <M extends MeshStandardMaterial | MeshBasicMaterial>(m: M) => { m.customProgramCacheKey = () => 'thin' + m.type; m.onBeforeCompile = (s) => { s.uniforms.uNear = u.uNear; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNear;').replace('#include <color_fragment>', '#include <color_fragment>' + ((m as MeshStandardMaterial).isMeshStandardMaterial ? NEAR : NEAR_FLAT)) }; return m }
    const all = {
      body: swim(new MeshStandardMaterial({ roughness: 0.42, metalness: 0.02 }), `
        float a=atan(vL.y-.1+.46*smoothstep(8.,12.4,vL.z),abs(vL.x)+.02);float n=fbm(vL.xz*.55+vL.y*.3),f=fbm(vL.zy*2.4+vL.x);
        float edge=-.12-.045*(vL.z-2.)+.32*(n-.5)-.1*sin(vL.z*.55+1.);
        float side=smoothstep(edge-.045,edge+.045,a);
        vec3 belly=mix(vec3(.86,.83,.75),vec3(.95,.93,.88),f);belly*=1.-.34*smoothstep(.0,1.,pow(.5+.5*cos(atan(vL.y,vL.x)*34.),2.4))*smoothstep(-3.5,.5,vL.z)*smoothstep(-.2,-.5,a);
        vec3 blue=mix(vec3(.045,.13,.33),vec3(.02,.05,.17),smoothstep(-.1,1.2,a));blue=mix(blue,vec3(.09,.27,.5),smoothstep(.45,.1,a-edge)*.75);
        /* 背の白い斑：雲の影 */
        vec2 q=vL.xz*vec2(.62,.4)+9.;float sp=vnoise(q+.5*vnoise(q*2.3));blue=mix(blue,vec3(.24,.46,.7),smoothstep(.62,.8,sp)*smoothstep(.15,.6,a)*.55);
        blue*=.86+.28*f;
        vec3 col=mix(belly,blue,side);
        /* 境目の橙の線：受付AI とおなじ制服の色 */
        float ln=abs(a-edge-.1);col=mix(col,vec3(.93,.3,.07),smoothstep(.036,.02,ln)*smoothstep(-10.5,-9.,vL.z)*smoothstep(8.,6.6,vL.z));
        float jaw=-.36-.055*(12.-vL.z)+.012*(12.-vL.z)*(12.-vL.z);float m=exp(-pow((vL.y-jaw)/.07,2.))*smoothstep(5.2,6.,vL.z);col*=1.-.82*m;
        diffuseColor.rgb*=col;`),
      fin: swim(new MeshStandardMaterial({ roughness: 0.45, metalness: 0.02, side: DoubleSide }), `
        float f=fbm(vL.xz*1.6);vec3 top=mix(vec3(.03,.08,.24),vec3(.09,.27,.5),smoothstep(.2,.8,f)*.7),und=vec3(.9,.87,.8);
        diffuseColor.rgb*=mix(und,top,smoothstep(-.12,.12,vLN.y))*(.85+.3*f);`, false),
      dorsal: swim(new MeshStandardMaterial({ roughness: 0.45, side: DoubleSide }), 'diffuseColor.rgb*=mix(vec3(.02,.07,.22),vec3(.07,.2,.42),fbm(vL.xz*2.));', false),
      strap: swim(new MeshStandardMaterial({ color: '#f26a1b', roughness: 0.55 }), 'diffuseColor.rgb*=(.92+.16*vnoise(vL.xy*6.));'),
      navy: new MeshStandardMaterial({ color: '#141d38', roughness: 0.4, metalness: 0.5 }), gold: new MeshStandardMaterial({ color: '#e2a94f', roughness: 0.3, metalness: 0.92 }),
      steel: new MeshStandardMaterial({ color: '#8b98b5', roughness: 0.36, metalness: 0.8 }), white: new MeshStandardMaterial({ color: '#f3efe6', roughness: 0.34 }), teal: new MeshStandardMaterial({ color: '#12a892', roughness: 0.66 }),
      eye: new MeshStandardMaterial({ color: '#05070d', roughness: 0.06, metalness: 0.1 }), lid: new MeshStandardMaterial({ color: '#14305f', roughness: 0.5, side: DoubleSide }), shine: new MeshBasicMaterial({ color: '#ffffff' }), iris: new MeshBasicMaterial({ color: '#66f3ff', toneMapped: false }),
      burnt: new MeshStandardMaterial({ color: '#39415c', roughness: 0.62, metalness: 0.45 }), ember: new MeshBasicMaterial({ color: '#ff8a32', toneMapped: false }),
      racks: tex.map(({ map, em }) => new MeshStandardMaterial({ map, emissiveMap: em, emissive: new Color('#ffffff'), emissiveIntensity: 1.5, roughness: 0.42, metalness: 0.35 })),
    }
    for (const m of [all.navy, all.gold, all.steel, all.white, all.teal, all.eye, all.lid, all.shine, all.iris, all.burnt, all.ember, ...all.racks]) thin(m)
    return all
  }, [u, tex])
  useEffect(() => { for (const m of [mat.body, mat.fin, mat.dorsal, mat.strap, mat.navy, mat.gold, mat.steel, mat.white, mat.eye, ...mat.racks]) { m.envMap = env; m.envMapIntensity = m === mat.body || m === mat.fin ? 0.28 : 0.8; m.needsUpdate = true } }, [env, mat])
  useEffect(() => () => {
    for (const g of Object.values(geo).flat()) g.dispose()
    for (const m of Object.values(mat).flat()) m.dispose()
    for (const q of tex) { q.map.dispose(); q.em.dispose() }
  }, [geo, mat, tex])

  const root = useRef<Group>(null), tail = useRef<Group>(null), fl = useRef<(Group | null)[]>([]), fk = useRef<(Mesh | null)[]>([]), racks = useRef<(Group | null)[]>([]), fans = useRef<(Mesh | null)[]>([]), head = useRef<Group>(null), back = useRef<Group>(null), lids = useRef<(Mesh | null)[]>([]), straps = useRef<(Mesh | null)[]>([]), smiles = useRef<(Mesh | null)[]>([])
  const s = useMemo(whaleRest, []), v = useMemo(() => new Vector3(), [])
  useFrame((_, dt) => {
    for (let o: Object3D | null = root.current; o; o = o.parent) if (!o.visible) return
    drive(s, dt)
    u.uSwim.value = s.t; u.uAmp.value = s.amp; u.uHurt.value = s.hurt; u.uLight.value = s.lights; u.uNear.value = s.near
    const slope = (z: number) => (bend(z + 0.2, s.t, s.amp) - bend(z - 0.2, s.t, s.amp)) / 0.4
    root.current!.rotation.z = s.roll
    const f = s.free, grin = f < 0 ? 0 : step(f, 2.1, 2.45) * (1 - step(f, 6.4, 6.8)) + step(f, 7.4, 7.7) * (1 - step(f, 10, 10.4))
    tail.current!.position.set(0, 0.8 + bend(-12.9, s.t, s.amp), -12.6)
    tail.current!.rotation.x = -slope(-12.9) * 0.9 - 0.35 * s.amp * Math.cos(-12.9 * 0.2 + s.t * 1.25)
    ;[-1, 1].forEach((d, i) => {
      const g = fl.current[i]!, f = Math.sin(s.t * 1.25 * 0.5 + 0.6)
      g.position.y = -1.5 + bend(5, s.t, s.amp)
      g.rotation.z = d * (-0.3 + 0.24 * f - 0.5 * s.down); g.rotation.y = d * (0.28 + 0.12 * Math.cos(s.t * 0.6))
      fk.current[i]!.rotation.z = d * 0.12 * Math.sin(s.t * 1.25 - 1.2)
      lids.current[i]!.rotation.x = -0.15 + 1.35 * Math.max(s.blink, s.down * 0.75, grin)
      smiles.current[i]!.visible = grin > 0.9; smiles.current[i]!.parent!.children[3].visible = grin < 0.5
    })
    back.current!.position.y = 2.2 + bend(-6.9, s.t, s.amp); back.current!.rotation.x = -slope(-6.9)
    head.current!.position.y = bend(7.5, s.t, s.amp)
    RACK_Z.forEach((z, i) => {
      const g = racks.current[i]!, [cy, , up] = cutAt(z)
      g.position.set(0, cy + up + 0.34 + bend(z, s.t, s.amp), z); g.rotation.x = -slope(z) - Math.atan((cutAt(z + 0.6)[0] + cutAt(z + 0.6)[2] - cutAt(z - 0.6)[0] - cutAt(z - 0.6)[2]) / 1.2)
      // 帯は前から順に外れ、左右へ開いて落ちる。荷は光になって消える
      const cut = f - 0.45 - i * 0.45
      for (const k of [0, 1]) {
        const m = straps.current[i * 2 + k]!, d = k ? -1 : 1, q = Math.max(0, cut)
        m.visible = cut < 2.4
        m.rotation.set(0, 0, d * (0.9 * step(q, 0, 0.5) + 0.7 * q)); m.position.set(d * 2.6 * q, 0.7 * step(q, 0, 0.25) - 4.2 * q * q, 0)
        m.scale.setScalar(1 - 0.7 * step(q, 1.2, 2.4))
      }
      const go = step(f, 0.9 + i * 0.45, 1.5 + i * 0.45)
      g.visible = go < 1; g.scale.setScalar(RACK_S[i] * (1 + 0.18 * Math.sin(Math.min(1, go * 1.6) * Math.PI)) * (1 - go * go)); g.position.y += 2.4 * go * go; g.rotation.y = 5 * go * go
      g.children[0].visible = !s.gone[i]; g.children[1].visible = s.gone[i]
      fans.current[i]!.rotation.y += dt * 9
      mat.racks[i].emissiveIntensity = s.lights * (1.35 + 0.35 * Math.sin(s.t * 7 + i * 2)) + 7 * go
      if (spots) { g.updateWorldMatrix(true, false); spots(i, v.set(0, 1.2 * RACK_S[i], 0).applyMatrix4(g.matrixWorld), g) }
    })
  })
  return (
    <group ref={root} name="raid-whale">
      <mesh geometry={geo.body} material={mat.body} castShadow frustumCulled={false} />
      {geo.straps.map((g, i) => <mesh key={i} ref={(m) => { straps.current[i] = m }} geometry={g} material={mat.strap} frustumCulled={false} />)}
      <group ref={back} position={[0, 2.2, -6.9]}><mesh geometry={geo.dorsal} material={mat.dorsal} rotation-z={Math.PI / 2} /></group>
      {[-1, 1].map((d, i) => (
        <group key={d} ref={(g) => { fl.current[i] = g }} position={[d * 3.35, -1.5, 4.6]}>
          <mesh geometry={geo.flipper} material={mat.fin} scale={[d, 1, 1]} />
        </group>
      ))}
      <group ref={tail}>{[-1, 1].map((d, i) => <mesh key={d} ref={(g) => { fk.current[i] = g }} geometry={geo.fluke} material={mat.fin} scale={[d, 1, 1]} />)}</group>
      <group ref={head}>
        {[-1, 1].map((d, i) => (
          <group key={d} position={[d * 3.66, 0.32, 7.75]} rotation={[-0.06, d * 1.3, 0]} scale={1.35}>
            <mesh geometry={geo.socket} material={mat.gold} />
            <mesh geometry={geo.eye} material={mat.eye} position-z={-0.12} />
            <mesh position={[0, 0, 0.298]}><ringGeometry args={[0.15, 0.2, 32]} /><primitive object={mat.iris} attach="material" /></mesh>
            <mesh geometry={geo.shine} material={mat.shine} position={[-0.12, 0.17, 0.24]} />
            <mesh ref={(g) => { lids.current[i] = g }} geometry={geo.lid} material={mat.lid} position-z={-0.12} />
            <mesh ref={(g) => { smiles.current[i] = g }} geometry={geo.smile} material={mat.shine} position={[0, -0.13, 0.33]} visible={false} />
          </group>
        ))}
        <group position={[0, 2.06, 9.15]} rotation={[0.24, 0, 0.12]} scale={1.05}>
          <mesh geometry={geo.hat} material={mat.teal} /><mesh geometry={geo.band} material={mat.gold} /><mesh geometry={geo.badge} material={mat.white} />
        </group>
      </group>
      {RACK_Z.map((z, i) => (
        <group key={z} ref={(g) => { racks.current[i] = g }} scale={RACK_S[i]}>
          <group>
            <mesh geometry={geo.shell} position-y={1.22} material={[mat.navy, mat.navy, mat.navy, mat.navy, mat.racks[i], mat.racks[i]].map((m, k) => (k < 2 ? mat.racks[i] : m))} castShadow />
            <mesh geometry={geo.frame} material={mat.gold} />
            <mesh ref={(g) => { fans.current[i] = g }} geometry={geo.fan} position-y={2.6} material={mat.steel} />
          </group>
          <group visible={false}><mesh geometry={geo.stub} material={mat.burnt} /><mesh geometry={geo.ember} material={mat.ember} /></group>
          <mesh geometry={geo.foot} material={mat.navy} />
        </group>
      ))}
    </group>
  )
}
