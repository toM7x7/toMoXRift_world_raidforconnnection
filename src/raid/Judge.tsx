/**
 * 内部層の審判官。nez-awas の判断系が、利用者を裁くためにまとった姿。
 * 目隠しの仮面・巻き毛・木槌・天秤。原点は足元、正面は +Z、高さ約 6.6 m。
 * 木槌・天秤・仮面は壊せる（parts.ts）。仮面が割れると、下からひとつ目がのぞく。
 */
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import {
  AdditiveBlending, BoxGeometry, BufferGeometry, CapsuleGeometry, Color, CylinderGeometry, DoubleSide, LatheGeometry, MathUtils,
  MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Quaternion, RepeatWrapping, SphereGeometry, SpriteMaterial, TorusGeometry, Vector2, Vector3, type Group, type Mesh, type Object3D,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { ease, span, useStudio } from './fx'
import type { PartId } from './parts'
import { FONT, makeCanvas } from './text'

export type JudgePart = Extract<PartId, 'mask' | 'gavel' | 'scale'>
/**
 * lift 木槌を振り上げている度合い、slam 打ち下ろした度合い、point 前へ突きつける度合い、sweep 天秤の腕を払う度合い（どれも 0〜1）
 * down 倒れ具合、calm 取り返されて静まった度合い、glow 力をためている明るさ
 */
export interface JudgePose { lift: number; slam: number; point: number; sweep: number; down: number; calm: number; glow: number; gone: Partial<Record<JudgePart, boolean>>; look: Vector3 | null }
export const judgePose = (): JudgePose => ({ lift: 0, slam: 0, point: 0, sweep: 0, down: 0, calm: 0, glow: 0, gone: {}, look: null })

const TAU = Math.PI * 2
const merge = (list: BufferGeometry[]) => {
  const flat = list.map((g) => { const f = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(f.attributes)) if (k !== 'position' && k !== 'normal') f.deleteAttribute(k); return f })
  return mergeGeometries(flat)!
}
const lathe = (pts: number[][], n = 48) => new LatheGeometry(pts.map(([r, y]) => new Vector2(r, y)), n)

/** 衣。ひだは裾ほど深い。前は左右に開き、内側の光がのぞく */
function robe(line = [[2.05, 0.5], [1.86, 0.8], [1.6, 1.35], [1.36, 1.95], [1.2, 2.5], [1.2, 2.95], [1.34, 3.3], [1.2, 3.62], [0.62, 3.86]]) {
  const g = new LatheGeometry(line.map(([r, y]) => new Vector2(r, y)), 200, 0.2, TAU - 0.4)
  const p = g.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(x, z), k = MathUtils.clamp((3.1 - y) / 2.6, 0, 1)
    const fold = Math.pow(Math.abs(Math.sin(a * 8.5)), 0.7) - 0.5
    const f = 1 + 0.17 * k * fold
    const hem = y < 0.6 ? 0.22 * Math.sin(a * 17) + 0.16 * Math.sin(a * 5 + 1) : 0
    p.setXYZ(i, x * f, y + hem, z * f * 0.86)
  }
  g.computeVertexNormals()
  return g
}
/** 仮面。額が広く、あごへ細くなる */
function mask() {
  const g = new SphereGeometry(1, 48, 40)
  const p = g.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    const chin = MathUtils.smoothstep(-y, 0.05, 1)
    const w = 0.72 * (1 - 0.46 * chin)
    const nose = z > 0 ? 0.13 * Math.exp(-((x / 0.13) ** 2)) * MathUtils.smoothstep(y, -0.42, -0.24) * (1 - MathUtils.smoothstep(y, -0.2, 0.02)) : 0
    const brow = z > 0 ? 0.05 * Math.exp(-(((y - 0.24) / 0.1) ** 2)) : 0
    p.setXYZ(i, x * w, y * 0.98, z * 0.56 + nose + brow + (z > 0 ? 0.05 * chin : 0))
  }
  g.computeVertexNormals()
  return g
}
/** 巻き毛。頭の上に 4 列、顔の左右に 6 段。端に渦が見える */
function wig() {
  const rolls: BufferGeometry[] = [], ends: BufferGeometry[] = []
  const cap = new SphereGeometry(0.86, 32, 20, 0, TAU, 0, Math.PI * 0.56)
  cap.scale(1, 1.02, 0.86); cap.translate(0, 0.3, -0.16)
  rolls.push(cap)
  for (let r = 0; r < 5; r++) {
    const a = 0.32 + r * 0.42, z = Math.cos(a) * 0.86 - 0.14, y = 0.2 + Math.sin(a) * 0.92, half = 0.72 - Math.abs(r - 1.5) * 0.07
    for (let i = -2; i <= 2; i++) {
      const g = new CapsuleGeometry(0.15, half * 0.3, 6, 14)
      g.rotateZ(Math.PI / 2 + i * -0.1); g.translate(i * half * 0.42, y - Math.abs(i) * 0.075 - i * i * 0.035, z)
      rolls.push(g)
    }
  }
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) {
    const y = 0.5 - i * 0.34, x = s * (0.84 + 0.12 * Math.sin(i * 0.9) + i * 0.035), r = 0.2 + 0.012 * i
    const g = new CylinderGeometry(r, r, 0.78, 24)
    g.rotateX(Math.PI / 2); g.translate(x, y, 0.02 + i * 0.05)
    rolls.push(g)
    for (const [k, q] of [[0.82, 0.035], [0.5, 0.032], [0.2, 0.03]]) {
      const t = new TorusGeometry(r * k, q, 6, 22, TAU * 0.86)
      t.rotateZ(i + k * 5); t.translate(x, y, 0.42 + i * 0.05)
      ends.push(t)
    }
  }
  return { rolls: merge(rolls), ends: merge(ends) }
}
/** 大きな手。にぎりこぶし（柄は Y 軸に通る） */
function fist() {
  const parts: BufferGeometry[] = []
  const palm = new SphereGeometry(0.42, 20, 14); palm.scale(1, 0.95, 0.62); palm.translate(0, 0, -0.1); parts.push(palm)
  for (let i = 0; i < 4; i++) {
    const f = new CapsuleGeometry(0.12, 0.34, 6, 12); f.rotateZ(Math.PI / 2 - 0.06); f.translate(0.02, 0.3 - i * 0.2, 0.26 - Math.abs(i - 1.3) * 0.03); parts.push(f)
    const k = new SphereGeometry(0.135, 12, 10); k.translate(0.3, 0.3 - i * 0.2, 0.14); parts.push(k)
  }
  const thumb = new CapsuleGeometry(0.125, 0.3, 6, 12); thumb.rotateZ(0.5); thumb.translate(-0.2, 0.36, 0.26); parts.push(thumb)
  const cuff = new CylinderGeometry(0.33, 0.4, 0.3, 24); cuff.rotateZ(Math.PI / 2); cuff.translate(0.52, -0.02, -0.12); parts.push(cuff)
  return merge(parts)
}
export function gavel() {
  const head = lathe([[0, -1.02], [0.62, -1.02], [0.7, -0.94], [0.7, -0.66], [0.58, -0.58], [0.6, -0.2], [0.5, 0], [0.6, 0.2], [0.58, 0.58], [0.7, 0.66], [0.7, 0.94], [0.62, 1.02], [0, 1.02]], 40)
  head.rotateX(Math.PI / 2); head.translate(0, 1.72, 0)
  const bands = [-0.8, -0.32, 0.32, 0.8].map((z) => { const t = new TorusGeometry(Math.abs(z) > 0.5 ? 0.71 : 0.6, 0.055, 8, 40); t.translate(0, 1.72, z); return t })
  const grip = lathe([[0, -0.95], [0.16, -0.92], [0.19, -0.8], [0.11, -0.62], [0.1, 0.2], [0.12, 0.8], [0.19, 1.02], [0.24, 1.2]], 20)
  const seals = [-1.03, 1.03].map((z) => { const t = new TorusGeometry(0.4, 0.045, 6, 36); t.translate(0, 1.72, z); return t })
  return { head: merge([head]), trim: merge([...bands, grip.clone().scale(1.02, 0.001, 1.02).translate(0, -0.8, 0)]), grip: merge([grip]), seals: merge(seals) }
}
function balance() {
  const post = lathe([[0, -0.9], [0.13, -0.86], [0.08, -0.6], [0.07, 0.4], [0.12, 0.6], [0.06, 0.95], [0.12, 1.1], [0.02, 1.42], [0, 1.44]], 18)
  const beam = new CapsuleGeometry(0.065, 2.3, 6, 12); beam.rotateZ(Math.PI / 2); beam.translate(0, 0.98, 0)
  const tips = [-1, 1].map((s) => { const t = new TorusGeometry(0.13, 0.04, 8, 20); t.translate(s * 1.2, 0.98, 0); return t })
  const pan = lathe([[0, -0.02], [0.3, 0], [0.5, 0.08], [0.62, 0.2], [0.66, 0.2], [0.55, 0.05], [0.32, -0.05], [0, -0.07]], 32)
  const cords = [0, 1, 2].map((i) => { const a = (i * TAU) / 3, g = new CylinderGeometry(0.014, 0.014, 1.02, 5); g.translate(0, 0.51, 0); g.rotateX(0); const q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(-Math.cos(a) * 0.6, 0.86, -Math.sin(a) * 0.6).normalize()); g.applyQuaternion(q); g.translate(Math.cos(a) * 0.6, 0.18, Math.sin(a) * 0.6); return g })
  return { post: merge([post]), beam: merge([beam, ...tips]), pan: merge([pan, ...cords]) }
}
const sleeve = () => {
  // 肩から手首へ広がる袖。+Z が手首の向き、長さ 1
  const g = lathe([[0.42, 0], [0.5, 0.25], [0.6, 0.6], [0.8, 1], [0.7, 1.0], [0.4, 0.72]], 40)
  const p = g.getAttribute('position')
  for (let i = 0; i < p.count; i++) { const y = p.getY(i), a = Math.atan2(p.getZ(i), p.getX(i)); const f = 1 + 0.1 * y * Math.sin(a * 7); p.setX(i, p.getX(i) * f); p.setZ(i, p.getZ(i) * f * 1.12) }
  g.rotateX(Math.PI / 2)
  g.computeVertexNormals()
  return g
}

const LAWS = ['第403条 立入禁止', '第404条 所在不明', '第429条 過剰要求', '第503条 業務停止', '第408条 時間切れ']
function pageTexture() {
  const c = makeCanvas(256, 360), g = c.g
  g.fillStyle = 'rgba(236,226,255,.92)'; g.beginPath(); g.roundRect(4, 4, 248, 352, 10); g.fill()
  g.fillStyle = '#5a2bb4'; g.font = `900 40px ${FONT}`; g.textAlign = 'center'; g.fillText('利用規約', 128, 58)
  g.fillStyle = '#7f62b8'
  for (let i = 0; i < 13; i++) g.fillRect(24, 84 + i * 19, 208 - ((i * 53) % 90), 7)
  g.strokeStyle = '#d8224c'; g.lineWidth = 6; g.save(); g.translate(186, 300); g.rotate(-0.24); g.strokeRect(-46, -24, 92, 48)
  g.fillStyle = '#d8224c'; g.font = `900 30px ${FONT}`; g.textBaseline = 'middle'; g.fillText('違反', 0, 2); g.restore()
  c.tex.needsUpdate = true
  return c
}
/** 裾からたれる長い規約。細かい条文と、ときどき朱の印 */
function rollTexture() {
  const c = makeCanvas(128, 768), g = c.g
  g.fillStyle = '#efe6ff'; g.fillRect(0, 0, 128, 768)
  g.fillStyle = '#c9b4ea'; g.fillRect(0, 0, 7, 768); g.fillRect(121, 0, 7, 768)
  g.fillStyle = '#6c4fb0'
  for (let i = 0; i < 50; i++) if (i % 9) g.fillRect(18, 10 + i * 15, 92 - ((i * 37) % 42), 5)
  g.strokeStyle = '#d8224c'; g.lineWidth = 5
  for (const y of [236, 610]) { g.beginPath(); g.arc(88, y, 20, 0, TAU); g.stroke() }
  c.tex.needsUpdate = true
  return c
}
/** 衣の内側を流れる判定の記録 */
function codeTexture() {
  const c = makeCanvas(512, 512), g = c.g
  g.fillStyle = '#8f8f8f'; g.fillRect(0, 0, 512, 512)
  g.font = '900 30px Consolas, monospace'; g.textBaseline = 'middle'
  const words = ['user: NG', 'join: NG', 'emoji: NG', 'mirror: NG', 'AFK: NG', 'item: NG', 'hello: NG', 'ALL: NG']
  for (let r = 0; r < 12; r++) for (let q = 0; q < 3; q++) { g.fillStyle = (r + q) % 3 ? '#e9e9e9' : '#ffffff'; g.fillText(words[(r * 3 + q * 5) % 8], 8 + q * 172, 22 + r * 42.6) }
  c.tex.wrapS = c.tex.wrapT = RepeatWrapping
  c.tex.repeat.set(5, 1.4)
  c.tex.needsUpdate = true
  return c
}
function glowTexture() {
  const c = makeCanvas(256, 256), g = c.g, r = g.createRadialGradient(128, 128, 0, 128, 128, 128)
  r.addColorStop(0, 'rgba(255,255,255,.95)'); r.addColorStop(0.16, 'rgba(255,255,255,.5)'); r.addColorStop(0.45, 'rgba(255,255,255,.13)'); r.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = r; g.fillRect(0, 0, 256, 256)
  g.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 8; i++) { g.save(); g.translate(128, 128); g.rotate((i * TAU) / 8 + 0.2); const l = g.createLinearGradient(0, 0, 122, 0); l.addColorStop(0, 'rgba(255,255,255,.6)'); l.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = l; g.beginPath(); g.moveTo(0, -5); g.lineTo(i % 2 ? 78 : 122, 0); g.lineTo(0, 5); g.fill(); g.restore() }
  c.tex.needsUpdate = true
  return c
}
function bandTexture() {
  const c = makeCanvas(2048, 128), g = c.g
  g.fillStyle = '#1b0d38'; g.fillRect(0, 0, 2048, 128)
  g.fillStyle = '#e2b566'; g.fillRect(0, 0, 2048, 10); g.fillRect(0, 118, 2048, 10)
  g.textBaseline = 'middle'; g.font = `900 66px ${FONT}`
  LAWS.slice(0, 4).forEach((s, i) => { g.fillStyle = i % 2 ? '#ff9df0' : '#fff0a8'; g.fillText(s, 20 + i * 512, 66, 470) })
  c.tex.wrapS = RepeatWrapping
  c.tex.needsUpdate = true
  return c
}

export function Judge({ drive, spots }: { drive: (p: JudgePose, t: number, dt: number) => void; spots?: (id: JudgePart, at: Vector3, group: Group) => void }) {
  const env = useStudio()
  const geo = useMemo(() => {
    const w = wig(), v = gavel(), b = balance()
    const band = new CylinderGeometry(0.75, 0.72, 0.36, 48, 1, true, -Math.PI * 0.62, Math.PI * 1.24)
    band.scale(1, 1, 0.85)
    const knot = merge([0.5, -0.4].map((r) => { const g = new BoxGeometry(0.2, 1.5, 0.04); g.translate(0, -0.75, 0); g.rotateZ(r * 0.6); return g }))
    // 胸の白い飾り布
    const jabot = merge([0, 1, 2, 3].map((i) => { const g = new SphereGeometry(0.34 - i * 0.03, 20, 12); g.scale(1.15 - i * 0.16, 0.52, 0.42); g.translate(0, 3.5 - i * 0.27, 1.05 - i * 0.02); return g }))
    const collar = new TorusGeometry(0.86, 0.17, 10, 40); collar.rotateX(Math.PI / 2 - 0.16); collar.scale(1.12, 1, 0.92); collar.translate(0, 3.68, 0)
    const pads = merge([-1, 1].map((s) => { const g = new SphereGeometry(0.86, 30, 16, 0, TAU, 0, Math.PI * 0.5); g.scale(1.05, 0.78, 0.98); g.rotateZ(-s * 0.4); g.translate(s * 1.32, 3.2, 0); return g }))
    // 前の合わせの金の縁
    const edges = merge([-1, 1].map((s) => { const pts = [[0.38, 0.62, 1.7], [0.33, 1.35, 1.36], [0.28, 1.95, 1.17], [0.26, 2.5, 1.05], [0.28, 3.0, 1.06], [0.4, 3.4, 1.02]]; return merge(pts.slice(1).map((q, i) => { const a = new Vector3(s * pts[i][0], pts[i][1], pts[i][2]), b2 = new Vector3(s * q[0], q[1], q[2]), l = a.distanceTo(b2), c = new CapsuleGeometry(0.05, l, 4, 8); c.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), b2.clone().sub(a).normalize())); c.translate((a.x + b2.x) / 2, (a.y + b2.y) / 2, (a.z + b2.z) / 2); return c })) }))
    const ribbon = new PlaneGeometry(0.36, 2.1, 2, 14); ribbon.translate(0, -1.05, 0)
    const core = lathe([[0, 0.4], [1.3, 0.7], [1.16, 1.4], [0.96, 2.2], [0.86, 3], [0.7, 3.5], [0, 3.6]], 40); core.scale(1, 1, 0.8)
    const lip = new TorusGeometry(0.13, 0.018, 6, 20, Math.PI * 0.7); lip.rotateZ(Math.PI * 0.15); lip.translate(0, 0, 0)
    return { hem: robe([[2.07, 0.49], [2.0, 0.6], [1.93, 0.72]]), hem2: robe([[1.89, 0.8], [1.86, 0.85]]), robe: robe(), mask: mask(), rolls: w.rolls, ends: w.ends, fist: fist(), gHead: v.head, gTrim: v.trim, gGrip: v.grip, gSeal: v.seals, post: b.post, beam: b.beam, pan: b.pan, sleeve: sleeve(), band, knot, jabot, collar, pads, edges, ribbon, core, lip }
  }, [])
  const art = useMemo(() => ({ page: pageTexture(), band: bandTexture(), glow: glowTexture(), code: codeTexture(), roll: rollTexture() }), [])
  const mat = useMemo(() => {
    const flow = { value: 0 }
    const paper = new MeshStandardMaterial({ map: art.page.tex, side: DoubleSide, roughness: 0.75, emissive: '#7a4fd0', emissiveIntensity: 0.22, transparent: true })
    const strip = new MeshStandardMaterial({ map: art.roll.tex, side: DoubleSide, roughness: 0.7, emissive: '#7038d8', emissiveIntensity: 0.3 })
    strip.onBeforeCompile = (s) => {
      s.uniforms.uT = flow
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT;').replace('#include <begin_vertex>', 'vec3 transformed=position;float k=-position.y;float ph=modelMatrix[3][0]*1.7+modelMatrix[3][2];transformed.z+=k*.16*sin(uT*2.1+k*2.6+ph);transformed.x+=k*.07*sin(uT*1.4+k*1.7+ph);')
    }
    return {
      flow, paper, strip,
      robe: new MeshStandardMaterial({ color: '#2a1d63', roughness: 0.62, metalness: 0.08, side: DoubleSide }),
      lining: new MeshStandardMaterial({ color: '#7b1f5c', roughness: 0.6, side: DoubleSide }),
      ivory: new MeshStandardMaterial({ color: '#f5efe2', roughness: 0.34, metalness: 0.03 }),
      hair: new MeshStandardMaterial({ color: '#e9e4f2', roughness: 0.6 }),
      curl: new MeshStandardMaterial({ color: '#a99cc8', roughness: 0.6 }),
      gold: new MeshStandardMaterial({ color: '#e2b566', roughness: 0.25, metalness: 0.95 }),
      pan: new MeshStandardMaterial({ color: '#e2b566', roughness: 0.36, metalness: 0.78, side: DoubleSide, emissive: '#a8622a', emissiveIntensity: 0.32 }),
      wood: new MeshStandardMaterial({ color: '#4a1a3a', roughness: 0.38, metalness: 0.25 }),
      dark: new MeshStandardMaterial({ color: '#120a26', roughness: 0.4, metalness: 0.4 }),
      cloth: new MeshBasicMaterial({ map: art.band.tex, side: DoubleSide, toneMapped: false }),
      line: new MeshBasicMaterial({ color: '#2a1536' }),
      heart: new MeshBasicMaterial({ map: art.code.tex, color: '#c332ff', toneMapped: false }),
      seal: new MeshBasicMaterial({ color: '#ff8df0', toneMapped: false }),
      eye: new MeshBasicMaterial({ color: '#ff4a8a', toneMapped: false }),
      flare: new SpriteMaterial({ map: art.glow.tex, color: '#ff8df0', toneMapped: false, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false }),
    }
  }, [art])
  useEffect(() => { for (const m of Object.values(mat)) if (m instanceof MeshStandardMaterial) { m.envMap = env; m.envMapIntensity = m === mat.gold ? 1.1 : 0.55; m.needsUpdate = true } }, [env, mat])
  useEffect(() => () => {
    for (const g of Object.values(geo)) g.dispose()
    for (const m of Object.values(mat)) if ('dispose' in m) m.dispose()
    for (const a of Object.values(art)) a.tex.dispose()
  }, [geo, mat, art])

  const root = useRef<Group>(null), head = useRef<Group>(null), hands = useRef<(Group | null)[]>([]), arms = useRef<(Mesh | null)[]>([]), eyes = useRef<(Mesh | null)[]>([])
  const pages = useRef<Group>(null), partG = useRef<Partial<Record<JudgePart, Group | null>>>({}), beam = useRef<Group>(null), pans = useRef<(Group | null)[]>([])
  const s = useMemo(() => ({ pose: judgePose(), v: new Vector3(), a: new Vector3(), b: new Vector3(), yaw: 0, pitch: 0, tilt: 0, warm: new Color('#c332ff'), calm: new Color('#46f0c8'), c: new Color() }), [])
  useFrame(({ clock }, dt) => {
    for (let o: Object3D | null = root.current; o; o = o.parent) if (!o.visible) return
    const t = clock.elapsedTime, p = s.pose, l = MathUtils.lerp
    p.lift = p.slam = p.point = p.sweep = p.down = p.calm = p.glow = 0; p.gone = {}; p.look = null
    drive(p, t, dt)
    const bob = Math.sin(t * 1.15), sink = Math.max(p.down, p.calm)
    root.current!.position.y = 0.34 + bob * 0.12 * (1 - sink) - 0.72 * sink
    root.current!.rotation.set(0.1 * p.slam + 0.16 * sink - 0.06 * p.lift, 0, 0.05 * p.down)
    mat.flow.value = t
    // 頭：見ている人へ。裁くときは見下ろす
    let yaw = Math.sin(t * 0.4) * 0.16, pitch = 0.06
    if (p.look) {
      root.current!.worldToLocal(s.v.copy(p.look))
      yaw = MathUtils.clamp(Math.atan2(s.v.x, s.v.z), -0.6, 0.6)
      pitch = MathUtils.clamp((4.9 - s.v.y) / Math.max(3, Math.hypot(s.v.x, s.v.z)), -0.1, 0.55) * 0.7
    }
    s.yaw = MathUtils.damp(s.yaw, yaw, 3.4, dt); s.pitch = MathUtils.damp(s.pitch, pitch, 3.4, dt)
    head.current!.rotation.set(s.pitch - 0.2 * p.lift + 0.55 * sink, s.yaw * (1 - sink), 0.03 * Math.sin(t * 0.8) + 0.12 * p.down)
    head.current!.position.set(0, 4.72 + 0.05 * bob - 0.12 * sink, 0.12 + 0.2 * sink)
    art.band.tex.offset.x = t * 0.035
    art.code.tex.offset.y = -t * (0.09 + 0.5 * p.glow)
    // 右手＝木槌（画面では左）、左手＝天秤
    const quake = p.lift * 0.05
    const R = hands.current[0]!, L = hands.current[1]!
    R.position.set(
      l(l(l(-2.35, -1.7, p.lift), -0.9, p.slam), -1.5, p.point) + Math.sin(t * 47) * quake,
      l(l(l(l(2.75 + 0.12 * Math.sin(t * 1.3), 5.2, p.lift), 1.35, p.slam), 2.9, p.point), 1.2, sink) + Math.sin(t * 53) * quake,
      l(l(l(l(1.15, 0.15, p.lift), 2.7, p.slam), 2.5, p.point), 1.3, sink))
    R.rotation.set(l(l(l(l(0.12, -0.75, p.lift), 1.75, p.slam), 1.15, p.point), 1.5, sink), l(0.25, 0, p.lift), l(l(0.28, 0.12, p.lift), 0.0, p.slam))
    L.position.set(l(l(2.72 + 0.5 * p.slam, 3.2 * Math.cos(p.sweep * 2.2), p.sweep), 1.9, sink), l(l(2.9 + 0.12 * Math.sin(t * 1.3 + 1.4), 3.1, p.lift), 1.4, sink), l(l(1.05, 2.2, p.sweep), 1.2, sink))
    L.rotation.set(l(0, 0.7, sink), 0, l(-0.06, -0.5, sink))
    // 持ち物を失った手は、親指を下へ向ける
    if (p.gone.gavel) R.rotation.z += Math.PI * (1 - sink)
    if (p.gone.scale) L.rotation.z -= Math.PI * (1 - sink)
    for (const e of eyes.current) if (e) e.visible = !!p.gone.mask
    // 袖は肩と手首を結ぶ
    arms.current.forEach((m, i) => {
      if (!m) return
      const h = hands.current[i]!, side = i ? 1 : -1
      s.a.set(side * 1.3, 3.22, 0.05); m.position.copy(s.a)
      s.b.copy(h.position); s.b.x -= side * 0.42; s.b.z -= 0.14
      const len = s.a.distanceTo(s.b)
      m.scale.set(1, 1, Math.max(0.3, len * 0.94))
      root.current!.localToWorld(s.b); m.lookAt(s.b)
    })
    // 天秤：罪の皿が下がっていく。振り上げている間は大きく傾く
    s.tilt = MathUtils.damp(s.tilt, 0.12 * Math.sin(t * 0.9) - 0.34 * Math.max(p.lift, p.point), 3, dt)
    beam.current!.rotation.z = s.tilt
    pans.current.forEach((g, i) => { if (g) { const k = i ? 1 : -1; g.position.set(k * 1.2, 0.9 - 1.04, 0); g.rotation.z = -s.tilt + 0.05 * Math.sin(t * 1.7 + i) } })
    // 規約の頁：背中で扇に開き、溜めるほど広がって速く揺れる
    pages.current!.children.forEach((g, i) => {
      const n = pages.current!.children.length, k = (i + 0.5) / n - 0.5, a = k * (3.3 + 0.5 * p.lift), r = 2.95 + 0.4 * p.lift + 0.1 * Math.sin(t * 1.5 + i * 1.9) - 0.8 * sink
      g.position.set(Math.sin(a) * r, 3.35 + Math.cos(a) * r * 0.9 - 1.3 * sink, -1.0 - 0.25 * Math.abs(k) + 0.08 * Math.sin(t * 2 + i))
      g.rotation.set(0.14 * Math.sin(t * (1.6 + p.glow * 3) + i * 2.1), 0.3 * Math.sin(t * 1.1 + i), -a + 0.08 * Math.sin(t * 1.3 + i * 1.3))
    })
    // 光の色：取り返されると受付と同じ青緑へ
    s.c.copy(s.warm).lerp(s.calm, p.calm).multiplyScalar(0.75 + 0.25 * Math.sin(t * 2.4) + p.glow * 1.1)
    mat.heart.color.copy(s.c)
    mat.seal.color.set('#ff8df0').lerp(s.calm, p.calm).multiplyScalar(0.8 + p.glow * 1.4)
    mat.eye.color.set('#ff3f7e').lerp(s.calm, p.calm)
    mat.flare.opacity = Math.min(1, p.glow) * 0.75
    for (const id of ['mask', 'gavel', 'scale'] as const) {
      const g = partG.current[id]
      if (!g) continue
      g.visible = !p.gone[id]
      if (spots) { g.updateWorldMatrix(true, false); spots(id, s.v.set(0, id === 'gavel' ? 1.72 : id === 'scale' ? 0.5 : 0, id === 'mask' ? 0.5 : 0).applyMatrix4(g.matrixWorld), g) }
    }
  })
  return (
    <group ref={root} name="raid-judge">
      <mesh geometry={geo.core} material={mat.heart} />
      <mesh geometry={geo.robe} material={mat.robe} castShadow receiveShadow />
      <mesh geometry={geo.hem} material={mat.pan} />
      <mesh geometry={geo.hem2} material={mat.pan} />
      <mesh geometry={geo.edges} material={mat.gold} />
      <mesh geometry={geo.pads} material={mat.robe} castShadow />
      <mesh geometry={geo.collar} material={mat.gold} />
      <mesh geometry={geo.jabot} material={mat.ivory} castShadow />
      {Array.from({ length: 17 }, (_, i) => { const a = 0.4 + (i / 16) * (TAU - 0.8); return <mesh key={i} geometry={geo.ribbon} material={mat.strip} position={[Math.sin(a) * 1.72, 0.95, Math.cos(a) * 1.44]} rotation-y={a} scale={[1.15, 0.6 + 0.2 * ((i * 5) % 3), 1]} /> })}
      <group ref={pages}>{Array.from({ length: 9 }, (_, i) => <mesh key={i} material={mat.paper}><planeGeometry args={[0.92, 1.3]} /></mesh>)}</group>
      {[0, 1].map((i) => <mesh key={i} ref={(m) => { arms.current[i] = m }} geometry={geo.sleeve} material={mat.robe} castShadow />)}
      <group ref={head} position-y={4.72} scale={1.12}>
        <mesh geometry={geo.rolls} material={mat.hair} castShadow />
        <mesh geometry={geo.ends} material={mat.curl} />
        {/* 仮面の下の顔：ひとつ目 */}
        <mesh scale={[0.6, 0.84, 0.44]} material={mat.dark}><sphereGeometry args={[1, 28, 20]} /></mesh>
        <mesh position={[0, -0.12, 0.42]} scale={[1.1, 0.8, 0.4]} material={mat.eye} ref={(m) => { eyes.current[0] = m }}><sphereGeometry args={[0.36, 28, 18]} /></mesh>
        <mesh position={[0, -0.12, 0.555]} scale={[0.24, 0.66, 0.2]} material={mat.line} ref={(m) => { eyes.current[1] = m }}><sphereGeometry args={[0.36, 18, 14]} /></mesh>
        <group ref={(g) => { partG.current.mask = g }}>
          <mesh geometry={geo.mask} material={mat.ivory} castShadow />
          <mesh geometry={geo.band} material={mat.cloth} position={[0, 0.1, 0]} />
          <mesh geometry={geo.lip} material={mat.line} rotation-z={Math.PI} position={[0, -0.47, 0.6]} />
        </group>
        <mesh geometry={geo.knot} material={mat.lining} position={[0, 0, -0.8]} />
      </group>
      <group ref={(g) => { hands.current[0] = g }}>
        <mesh geometry={geo.fist} material={mat.ivory} castShadow />
        <group ref={(g) => { partG.current.gavel = g }} position={[0, 0, 0.1]}>
          <mesh geometry={geo.gHead} material={mat.wood} castShadow />
          <mesh geometry={geo.gGrip} material={mat.gold} castShadow />
          <mesh geometry={geo.gTrim} material={mat.gold} />
          <mesh geometry={geo.gSeal} material={mat.seal} />
          <sprite position-y={1.72} scale={5.2} material={mat.flare} />
        </group>
      </group>
      <group ref={(g) => { hands.current[1] = g }}>
        <mesh geometry={geo.fist} material={mat.ivory} scale={[-1, 1, 1]} castShadow />
        <group ref={(g) => { partG.current.scale = g }} position={[0, 0.2, 0.1]}>
          <mesh geometry={geo.post} material={mat.gold} castShadow />
          <group position-y={0.98} ref={beam}><group position-y={-0.98}><mesh geometry={geo.beam} material={mat.gold} castShadow /></group>
            {[0, 1].map((i) => (
              <group key={i} ref={(g) => { pans.current[i] = g }}>
                <mesh geometry={geo.pan} material={mat.pan} position-y={-0.9} castShadow />
                {i ? <mesh position-y={-0.62} material={mat.seal}><octahedronGeometry args={[0.24]} /></mesh>
                  : <mesh position-y={-0.6} material={mat.paper} rotation-x={-0.5}><planeGeometry args={[0.5, 0.7]} /></mesh>}
              </group>
            ))}
          </group>
        </group>
      </group>
    </group>
  )
}
export const swingAt = (t: number, hit: number, rise = 900) => ({
  /** t は予告が始まってからの ms、hit は判定の時刻。振り上げてから 160ms で打ち下ろし、700ms で戻る */
  lift: ease(span(t, hit - rise, hit - 220)) * (1 - span(t, hit - 160, hit - 20)),
  slam: span(t, hit - 160, hit) ** 2 * (1 - ease(span(t, hit + 260, hit + 800))),
})
