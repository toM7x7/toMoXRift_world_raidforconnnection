/**
 * 受付AI nez-awas。空港の案内ロボのような白い胴と黒いガラスの顔。
 * 受付では人の背丈で笑っている。幕2 で殻が割れ、背中の遮断機が開き、帽子の下から警告灯が出る。
 * 寸法は広場の姿（高さ約 6 m、胸の弱点は y=1.6・z=1.36）。受付では縮めて使う。
 */
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import {
  AdditiveBlending, BufferGeometry, CapsuleGeometry, CatmullRomCurve3, CylinderGeometry, DoubleSide, Euler, Float32BufferAttribute, LatheGeometry,
  MathUtils, MeshBasicMaterial, MeshStandardMaterial, SphereGeometry, Quaternion, TorusGeometry, Vector2, Vector3, type Group, type Mesh, type Object3D } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { FONT, makeCanvas } from './text'
import { back, ease, span, useStudio } from './fx'
import { ClawGlove, EyeRing, StolenGavel, type LootState } from './Loot'

/** hostile: 0＝案内係、1＝本性。glitch: 画面の乱れ 0〜1。talk: 口を動かす */
export interface Mood { hostile: number; glitch: number; bow?: number; talk?: boolean; sad?: boolean; look?: Vector3 | null
  /** 力をためている、倒れている、奪った力（幕4） */
  charge?: number; down?: number; loot?: LootState }

/** 受付のあいさつ。greetAt＝おじぎを始める時刻（performance.now）。over は撮影のときに表情を決める */
export const hostAct = { greetAt: -1e9, over: null as Partial<Mood> | null }

const NONE: LootState = { gate: 0, core: 0, eye: 0 }
/** おじぎで脱いだ帽子の通り道（体の座標）。上へ持ち上げ、頭の外側を回して、胸の前へ下ろす。最後は、てっぺんを前に向けて胸に当てる */
const HAT_OUT = [new Vector3(-2.3, 8.1, 0.9), new Vector3(-4.6, 4.2, 2.6), new Vector3(-0.5, 2.3, 2)] as const
const HAT_CHEST = new Euler(1.05, 0.3, -0.12)
/** 帽子のまん中から見た、つばを持つ手 */
const HAT_HAND = new Vector3(-0.66, -0.12, 0.06)
const TAU = Math.PI * 2
const PANELS = 6
/** 胴の輪郭（半径, 高さ）。裾が広がり、腰でしまり、肩で少し戻る */
const outline: [number, number][] = [
  [1.72, 0.42], [1.7, 0.62], [1.6, 0.95], [1.42, 1.4], [1.24, 1.9], [1.08, 2.42], [1, 2.85], [1.02, 3.12], [0.94, 3.32], [0.7, 3.42],
]
function profile(k: number, from = 0, to = outline.length) {
  const curve = new CatmullRomCurve3(outline.slice(from, to).map(([r, y]) => new Vector3(r * k, y, 0)))
  return curve.getPoints(22).map((p) => new Vector2(Math.max(0.001, p.x), p.y))
}
/** 角の丸い箱と球の中間。頭の外形 */
const headZ = (x: number, y: number, w: number, h: number, d: number, n = 3.4) =>
  d * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(x / w), n) - Math.pow(Math.abs(y / h), n)), 1 / n)
function headShell(w: number, h: number, d: number) {
  const g = new SphereGeometry(1, 56, 36)
  const p = g.getAttribute('position')
  const n = 3.4
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    const k = Math.pow(Math.abs(x) ** n + Math.abs(y) ** n + Math.abs(z) ** n, -1 / n)
    p.setXYZ(i, x * k * w, y * k * h, z * k * d)
  }
  g.computeVertexNormals()
  return g
}
/** 頭の前面にそって曲がる画面。UV は正面から */
function faceGlass(w: number, h: number, d: number, sx: number, sy: number) {
  const pos: number[] = [], uv: number[] = [], idx: number[] = []
  const nx = 24, ny = 16
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const u = i / nx, v = j / ny
    const x = (u * 2 - 1) * w * sx, y = (v * 2 - 1) * h * sy
    pos.push(x, y, headZ(x, y, w, h, d) + 0.022)
    uv.push(u, v)
    if (i < nx && j < ny) {
      const a = j * (nx + 1) + i
      idx.push(a, a + 1, a + nx + 2, a, a + nx + 2, a + nx + 1)
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}
/** 白手袋。手のひら・4 本の指・親指・折り返し */
function glove() {
  const parts: BufferGeometry[] = []
  const palm = headShell(0.34, 0.36, 0.17)
  parts.push(palm)
  for (let i = 0; i < 4; i++) {
    const g = new CapsuleGeometry(0.083, 0.3 - Math.abs(i - 1.4) * 0.05, 5, 12)
    g.rotateX(0.24 + i * 0.03)
    g.translate((i - 1.5) * 0.172, 0.47 - Math.abs(i - 1.4) * 0.05, 0.05)
    parts.push(g)
  }
  const thumb = new CapsuleGeometry(0.088, 0.24, 5, 12)
  thumb.rotateZ(-0.95)
  thumb.translate(0.42, 0.06, 0.08)
  parts.push(thumb)
  const wrist = new SphereGeometry(0.235, 20, 12)
  wrist.scale(1, 0.5, 0.9)
  wrist.translate(0, -0.44, 0)
  parts.push(wrist)
  const cuff = new TorusGeometry(0.24, 0.075, 10, 28)
  cuff.rotateX(Math.PI / 2)
  cuff.translate(0, -0.42, 0)
  parts.push(cuff)
  return mergeGeometries(parts.map((g) => { const f = g.index ? g.toNonIndexed() : g; f.deleteAttribute('uv'); return f }))!
}

function build() {
  const w = 1.72, h = 1.18, d = 1.06
  const collar = new TorusGeometry(0.78, 0.16, 14, 40)
  collar.rotateX(Math.PI / 2)
  const knotL = new SphereGeometry(0.2, 16, 12)
  knotL.scale(1.75, 1, 0.55)
  knotL.rotateZ(-0.35)
  knotL.translate(-0.34, -0.12, 0.88)
  const knotR = new SphereGeometry(0.2, 16, 12)
  knotR.scale(1.75, 1, 0.55)
  knotR.rotateZ(0.35)
  knotR.translate(0.34, -0.12, 0.88)
  const knot = new SphereGeometry(0.13, 14, 10)
  knot.translate(0, -0.08, 0.98)
  const step = TAU / PANELS
  return {
    // 前の 1 枚は弱点の台座になるので開かない。継ぎ目は 1.2°
    panel: new LatheGeometry(profile(1), 14, -step / 2 + 0.01, step - 0.02),
    inner: new LatheGeometry(profile(0.86), 48),
    skirt: new LatheGeometry([[1.5, 0.12], [1.76, 0.14], [1.82, 0.2], [1.82, 0.3], [1.76, 0.38], [1.5, 0.4]].map(([r, y]) => new Vector2(r, y)), 64),
    head: headShell(w, h, d),
    face: faceGlass(w, h, d, 0.8, 0.76),
    ear: new LatheGeometry([[0.45, -0.1], [0.45, 0.03], [0.42, 0.11], [0.34, 0.15], [0, 0.15]].map(([r, y]) => new Vector2(r, y)), 36),
    scarf: mergeGeometries([collar, knotL, knotR, knot].map((g) => { const f = g.toNonIndexed(); f.deleteAttribute('uv'); return f }))!,
    hat: new LatheGeometry([[0.56, 0], [0.58, 0.02], [0.62, 0.3], [0.6, 0.4], [0.5, 0.45], [0, 0.46]].map(([r, y]) => new Vector2(r, y)), 40),
    band: new LatheGeometry([[0.595, 0.04], [0.61, 0.05], [0.622, 0.14], [0.61, 0.15]].map(([r, y]) => new Vector2(r, y)), 40),
    beacon: new CapsuleGeometry(0.2, 0.14, 8, 20),
    glove: glove(),
    ring: new TorusGeometry(2.06, 0.05, 8, 14, TAU / 8 - 0.16),
    sweep: (() => {
      // 根元から先へ消える光。頂点の濃さで消す
      const g = new CylinderGeometry(0.06, 0.8, 3.4, 24, 6, true)
      const y = g.getAttribute('position'), c = new Float32Array(y.count * 4)
      for (let i = 0; i < y.count; i++) c.set([1, 1, 1, Math.pow((y.getY(i) + 1.7) / 3.4, 1.7)], i * 4)
      g.setAttribute('color', new Float32BufferAttribute(c, 4))
      return g
    })(),
    barHub: new CylinderGeometry(0.17, 0.17, 0.3, 18).rotateX(Math.PI / 2),
  }
}

/** 顔。案内＝半月の目、本性＝ひとつ目。乱れている間は横にずれる */
function paintFace(g: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, m: Mood, blink: number, gx: number, gy: number, mouth: number, tick: number) {
  const W = 640, H = 448
  g.setTransform(1, 0, 0, 1, 0, 0)
  g.clearRect(0, 0, W, H)
  const bg = g.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#13213d')
  bg.addColorStop(0.5, '#060c1b')
  bg.addColorStop(1, '#0a1530')
  g.beginPath()
  g.roundRect(4, 4, W - 8, H - 8, 130)
  g.fillStyle = bg
  g.fill()
  g.save()
  g.clip()
  const mad = m.hostile > 0.5
  const ink = mad ? '#ff5238' : m.sad ? '#8fb8ff' : '#7dffe6'
  g.shadowColor = ink
  g.shadowBlur = 26
  g.lineCap = 'round'
  if (mad) {
    // まぶたで上を切った目。瞳は見ている人を追う
    const x = W / 2, y = H / 2 + 8
    g.beginPath()
    g.moveTo(x - 226, y - 40)
    g.quadraticCurveTo(x, y - 122, x + 226, y - 40)
    g.quadraticCurveTo(x + 150, y + 112, x, y + 122)
    g.quadraticCurveTo(x - 150, y + 112, x - 226, y - 40)
    g.fillStyle = '#ff4a30'
    g.fill()
    g.save()
    g.clip()
    g.shadowBlur = 0
    const iris = g.createRadialGradient(x + gx * 74, y + gy * 30, 8, x + gx * 74, y + gy * 30, 118)
    iris.addColorStop(0, '#fff7c9')
    iris.addColorStop(0.3, '#ffc046')
    iris.addColorStop(0.62, '#ff5a2b')
    iris.addColorStop(1, '#a3121d')
    g.fillStyle = iris
    g.fillRect(0, 0, W, H)
    g.fillStyle = '#1a0208'
    g.beginPath()
    g.ellipse(x + gx * 74, y + gy * 30, 17, 84 * (1 - blink * 0.7), 0, 0, TAU)
    g.fill()
    g.restore()
    g.fillStyle = '#060c1b'
    g.fillRect(0, 0, W, y - 122 + 190 * blink)
  } else {
    g.strokeStyle = ink
    g.lineWidth = 30
    for (const s of [-1, 1]) {
      const x = W / 2 + s * 128 + gx * 26, y = H / 2 - 4 + gy * 14
      g.beginPath()
      if (m.sad) { g.moveTo(x - 42, y - 6 + s * 12); g.lineTo(x + 42, y - 6 - s * 12) }
      else if (blink > 0.5) { g.moveTo(x - 46, y + 8); g.lineTo(x + 46, y + 8) }
      else g.arc(x, y + 30, 50, Math.PI * 1.1, Math.PI * 1.9)
      g.stroke()
      g.shadowBlur = 0
      g.fillStyle = '#ff9fae66'
      g.beginPath()
      g.ellipse(W / 2 + s * 196, H / 2 + 72, 30, 14, 0, 0, TAU)
      g.fill()
      g.shadowBlur = 26
    }
    g.lineWidth = 16
    g.beginPath()
    if (mouth > 0.1) { g.ellipse(W / 2 + gx * 26, H / 2 + 74, 26, 8 + 20 * mouth, 0, 0, TAU); g.fillStyle = ink; g.fill() }
    else { g.arc(W / 2 + gx * 26, H / 2 + 44, 34, Math.PI * 0.16, Math.PI * 0.84); g.stroke() }
  }
  g.shadowBlur = 0
  // 画面の走査線
  g.fillStyle = 'rgba(4,8,20,.2)'
  for (let y = 0; y < H; y += 7) g.fillRect(0, y, W, 2)
  g.restore()
  if (m.glitch > 0.02) {
    for (let i = 0; i < 9; i++) {
      const r = Math.abs(Math.sin(tick * 12.9898 + i * 78.233) * 43758.5453) % 1
      if (r > m.glitch) continue
      const y = Math.floor(r * 53 * 97) % (H - 40), hh = 10 + (Math.floor(r * 997) % 38), dx = (r - m.glitch / 2) * 260
      g.save()
      g.globalCompositeOperation = 'source-atop'
      g.drawImage(g.canvas as CanvasImageSource, 0, y, W, hh, dx, y, W, hh)
      g.fillStyle = i % 2 ? 'rgba(255,40,70,.4)' : 'rgba(40,255,240,.32)'
      g.fillRect(0, y, W, hh * 0.4)
      g.restore()
    }
  }
}

const badgeTex = () => {
  const c = makeCanvas(320, 200)
  const g = c.g
  g.fillStyle = '#fffaf0'; g.beginPath(); g.roundRect(3, 3, 314, 194, 26); g.fill()
  g.fillStyle = '#12b59b'; g.beginPath(); g.roundRect(3, 3, 314, 62, [26, 26, 0, 0]); g.fill()
  g.textAlign = 'center'; g.textBaseline = 'middle'
  g.fillStyle = '#fff'; g.font = `bold 38px ${FONT}`; g.fillText('受付', 160, 36)
  g.fillStyle = '#16294a'; g.font = `900 58px Arial, ${FONT}`; g.fillText('nez-awas', 160, 128, 290)
  c.tex.needsUpdate = true
  return c
}

export function NezAwas({ mood, phase = 0, loot = false }: { mood: (m: Mood) => void; phase?: number; loot?: boolean }) {
  const geo = useMemo(build, [])
  const env = useStudio()
  const cv = useMemo(() => makeCanvas(640, 448), [])
  const badge = useMemo(badgeTex, [])
  const mat = useMemo(() => ({
    shell: new MeshStandardMaterial({ color: '#f3efe6', roughness: 0.3, metalness: 0.04, side: DoubleSide }),
    dark: new MeshStandardMaterial({ color: '#141b30', roughness: 0.42, metalness: 0.55 }),
    gold: new MeshStandardMaterial({ color: '#e2b566', roughness: 0.26, metalness: 0.95 }),
    cloth: new MeshStandardMaterial({ color: '#12a892', roughness: 0.72 }),
    // 帽子。脱いで傾けると内側も見える
    navy: new MeshStandardMaterial({ color: '#1c3b78', roughness: 0.58, side: DoubleSide }),
    glove: new MeshStandardMaterial({ color: '#fbfaf6', roughness: 0.62 }),
    light: new MeshBasicMaterial({ color: '#7dffe6', toneMapped: false }),
    lamp: new MeshBasicMaterial({ color: '#ff3b22', toneMapped: false }),
    red: new MeshStandardMaterial({ color: '#e2342b', roughness: 0.42, emissive: '#7a0d08', emissiveIntensity: 0.7 }),
    white: new MeshStandardMaterial({ color: '#f6f3ec', roughness: 0.42 }),
    core: new MeshBasicMaterial({ color: '#ff3d22', toneMapped: false, transparent: true, opacity: 0 }),
    cone: new MeshBasicMaterial({ color: '#ff4a2c', toneMapped: false, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, vertexColors: true }),
  }), [])
  useEffect(() => {
    for (const m of Object.values(mat)) if (m instanceof MeshStandardMaterial) { m.envMap = env; m.envMapIntensity = 0.62; m.needsUpdate = true }
  }, [env, mat])
  useEffect(() => () => {
    for (const g of Object.values(geo)) g.dispose()
    for (const m of Object.values(mat)) m.dispose()
    cv.tex.dispose()
    badge.tex.dispose()
  }, [geo, mat, cv, badge])

  const root = useRef<Group>(null), head = useRef<Group>(null), hat = useRef<Group>(null), beacon = useRef<Group>(null), rings = useRef<Group>(null)
  const panels = useRef<(Mesh | null)[]>([]), bars = useRef<(Group | null)[]>([]), hands = useRef<(Group | null)[]>([])
  const s = useMemo(() => ({ mood: { hostile: 0, glitch: 0, bow: 0 } as Mood, stamp: '', gx: 0, gy: 0, v: new Vector3(), u: new Vector3(), q: new Quaternion(), k: new Quaternion() }), [])
  useFrame(({ clock }, dt) => {
    // 出番でないとき（親ごと隠れているとき）は動かさない
    for (let o: Object3D | null = root.current; o; o = o.parent) if (!o.visible) return
    const t = clock.elapsedTime + phase
    const m = s.mood
    m.look = null
    m.talk = m.sad = false
    m.glitch = m.bow = m.charge = m.down = 0
    m.loot = NONE
    mood(m)
    const H = m.hostile
    // 顔の向き：見ている人へ。体より先に動く
    let gx = Math.sin(t * 0.37) * 0.3, gy = Math.sin(t * 0.53) * 0.2
    if (m.look && head.current) {
      s.v.copy(m.look)
      root.current!.worldToLocal(s.v)
      gx = MathUtils.clamp(Math.atan2(s.v.x, s.v.z) / 0.9, -1, 1)
      gy = MathUtils.clamp((4.8 - s.v.y) / Math.max(2, Math.hypot(s.v.x, s.v.z)) , -1, 1)
    }
    s.gx = MathUtils.damp(s.gx, gx, 5, dt)
    s.gy = MathUtils.damp(s.gy, gy, 5, dt)
    const breath = Math.sin(t * 1.7)
    root.current!.position.y = 0.08 + breath * 0.035
    const hd = head.current!
    hd.position.y = 4.72 + breath * 0.045 + H * 0.24
    hd.rotation.set(s.gy * 0.24 - 0.02 + H * 0.05, s.gx * 0.5, Math.sin(t * 0.9) * 0.035 * (1 - H) + (m.sad ? 0.1 : 0))
    hd.position.x = m.glitch > 0.3 ? Math.sin(t * 91) * 0.05 * m.glitch : 0
    // 殻：前は残し、横と後ろの 5 枚が開く
    panels.current.forEach((p, i) => {
      if (!p) return
      const open = i === 0 ? 0 : back(H * 1.3 - (i % 3) * 0.12)
      const a = (i * TAU) / PANELS
      const out = open * (i === 0 ? 0 : 0.46 + 0.04 * Math.sin(t * 2.3 + i))
      p.position.set(Math.sin(a) * out, open * 0.18, Math.cos(a) * out)
      p.rotation.set(0, a, 0)
      p.rotateX(open * 0.13)
    })
    mat.core.opacity = H
    mat.light.color.set(H > 0.5 ? '#ff5b35' : m.sad ? '#7fa8ff' : '#7dffe6')
    // 後光の環：案内中は読み込み中の印のように 1 か所だけ明るい。本性では外れて回る
    rings.current!.rotation.z = -t * (0.5 + H * 0.9)
    rings.current!.children.forEach((r, i) => {
      const a = (i * TAU) / 8 + TAU / 16
      const out = H * (0.2 + 0.1 * Math.sin(t * 3 + i * 1.7))
      r.position.set(Math.cos(a) * out, Math.sin(a) * out, 0)
      r.scale.setScalar(1 + H * 0.1)
    })
    // 帽子が浮いて、警告灯が出る
    const pop = back(H * 1.2 - 0.1)
    hat.current!.position.set(-0.42 - pop * 1.02, 1.12 + pop * 0.32 + (H > 0.9 ? Math.sin(t * 2.6) * 0.08 : 0), 0.05)
    hat.current!.rotation.set(0, 0, 0.2 + pop * 0.62)
    beacon.current!.visible = H > 0.05
    beacon.current!.position.y = 0.9 + pop * 0.34
    beacon.current!.rotation.y = t * 5.2
    mat.cone.opacity = 0.62 * Math.max(0, pop)
    // 遮断機の腕：背中で扇に開く
    bars.current.forEach((b, i) => {
      if (!b) return
      const side = i < 3 ? -1 : 1, k = i % 3
      const o = Math.max(0, back(H * 1.45 - 0.16 - k * 0.13))
      b.visible = o > 0.01
      b.rotation.z = side * (-0.36 - (0.42 + k * 0.52 + Math.sin(t * 1.3 + i) * 0.035) * o)
      b.scale.setScalar(Math.max(0.01, Math.min(1, o * 1.4)))
    })
    const bow = m.bow ?? 0
    const down = m.down ?? 0, charge = m.charge ?? 0
    root.current!.rotation.x = bow * 0.2 + down * 0.2
    root.current!.rotation.z = down * 0.07
    hd.rotation.x += bow * 0.42 + down * 0.5 - charge * 0.24
    hd.position.y -= down * 0.2
    hands.current.forEach((g, i) => {
      if (!g) return
      const side = i ? 1 : -1
      // 案内＝片手を胸に、片手で行き先を示す。本性＝両手を広げて指を立てる
      const f = side < 0
        ? { x: -1.5, y: 2.12 + breath * 0.06, z: 1.32, rx: 0.1, ry: 0.5, rz: -1.35 }
        : { x: 2.08, y: 2.7 + breath * 0.09, z: 0.86, rx: -0.5, ry: -0.35, rz: -0.72 + Math.sin(t * 1.2) * 0.09 }
      const h = { x: side * 2.75, y: 2.7 + Math.sin(t * 1.9 + i * 2) * 0.16, z: 1.35, rx: -0.42, ry: side * -0.28, rz: side * -0.3 }
      const k = MathUtils.clamp(H, 0, 1)
      const l = MathUtils.lerp
      g.position.set(l(f.x, h.x, k), l(f.y, h.y, k) + Math.sin(k * Math.PI) * 0.5, l(f.z, h.z, k))
      g.rotation.set(l(f.rx, h.rx, k), l(f.ry, h.ry, k), l(f.rz, h.rz, k))
      // 爪の籠手をはめている間は、手袋を隠す
      g.children[0].visible = g.children[1].visible = (m.loot?.gate ?? 0) < 0.9
      if (charge) { s.v.set(side * 2.15 + Math.sin(t * 45 + i) * 0.03, 6.5, 0.35); g.position.lerp(s.v, charge); g.rotation.x = l(g.rotation.x, -0.1, charge); g.rotation.z = l(g.rotation.z, side * 0.2, charge) }
      if (down) { s.v.set(side * 2.1, 0.95, 1.8); g.position.lerp(s.v, down); g.rotation.x = l(g.rotation.x, 1.35, down) }
      g.scale.set(side * l(0.88, 1.36, k), l(0.88, 1.36, k), l(0.88, 1.36, k))
      if (bow > 0 && side < 0) {
        // 前半：手が頭の横を通って、帽子のつばへ。後半：帽子を持ち上げ、頭の外側を回して胸の前へ
        const a = ease(span(bow, 0, 0.36)), d = ease(span(bow, 0.36, 1)), e = 1 - d, h2 = hat.current!
        s.v.copy(h2.position).applyQuaternion(hd.quaternion).add(hd.position).multiplyScalar(e * e * e)
          .addScaledVector(HAT_OUT[0], 3 * e * e * d).addScaledVector(HAT_OUT[1], 3 * e * d * d).addScaledVector(HAT_OUT[2], d * d * d)
        g.position.lerp(s.u.copy(s.v).add(HAT_HAND), a)
        g.position.x -= Math.sin(a * Math.PI) * 1.2
        g.rotation.set(l(g.rotation.x, 0.1, a), l(g.rotation.y, 0.4, a), l(g.rotation.z, l(-0.5, -1.2, d), a))
        // 帽子は頭の子なので、頭の座標に直して置く
        s.q.copy(hd.quaternion).invert()
        h2.position.copy(s.v).sub(hd.position).applyQuaternion(s.q)
        h2.quaternion.slerp(s.k.setFromEuler(HAT_CHEST).premultiply(s.q), d)
      }
    })
    // 顔の絵は変わったときだけ描く（最大 15 回/秒）
    const beat = t % 4.3
    const blink = beat < 0.16 ? Math.sin((beat / 0.16) * Math.PI) : 0
    const tick = Math.floor(t * 15)
    const mouth = m.talk ? Math.abs(Math.sin(t * 9.1)) * (0.5 + 0.5 * Math.sin(t * 3.7)) : 0
    const stamp = [H > 0.5, m.sad, Math.round(blink * 3), Math.round(s.gx * 14), Math.round(s.gy * 10), Math.round(mouth * 4), m.glitch > 0.02 ? tick : 0].join()
    if (stamp !== s.stamp) {
      s.stamp = stamp
      paintFace(cv.g, m, blink, s.gx, s.gy, mouth, tick)
      cv.tex.needsUpdate = true
    }
  })

  return (
    <group ref={root}>
      <mesh geometry={geo.skirt} material={mat.dark} castShadow />
      {[0.1, 0.5].map((y, i) => (
        <mesh key={y} position-y={y} rotation-x={Math.PI / 2} material={mat.light}>
          <torusGeometry args={[i ? 1.715 : 1.62, 0.032, 6, 64]} />
        </mesh>
      ))}
      <mesh geometry={geo.inner} material={mat.dark} />
      {[0.9, 1.35, 1.8, 2.25, 2.7].map((y, i) => (
        <mesh key={y} position-y={y} rotation-x={Math.PI / 2} material={mat.core}>
          <torusGeometry args={[1.36 - i * 0.125, 0.04, 6, 48]} />
        </mesh>
      ))}
      {Array.from({ length: PANELS }, (_, i) => (
        <mesh key={i} ref={(m) => { panels.current[i] = m }} geometry={geo.panel} material={mat.shell} castShadow receiveShadow />
      ))}
      <mesh geometry={geo.scarf} material={mat.cloth} position-y={3.42} castShadow />
      <mesh position={[0.52, 2.62, 0.915]} rotation={[-0.12, 0.5, -0.06]}>
        <planeGeometry args={[0.62, 0.39]} />
        <meshBasicMaterial map={badge.tex} transparent toneMapped={false} />
      </mesh>
      <group position={[0, 2.95, -0.9]}>
        {Array.from({ length: 6 }, (_, i) => (
          <group key={i} ref={(g) => { bars.current[i] = g }} visible={false} position={[(i < 3 ? -1 : 1) * 0.42, 0, -0.1 * (i % 3)]}>
            <mesh geometry={geo.barHub} material={mat.gold} />
            {Array.from({ length: 7 }, (_, k) => (
              <mesh key={k} position={[0, 0.45 + k * 0.57, 0]} material={k % 2 ? mat.white : mat.red} castShadow>
                <boxGeometry args={[0.42 - k * 0.018, 0.57, 0.12]} />
              </mesh>
            ))}
            <mesh position={[0, 4.24, 0]} material={mat.lamp}><sphereGeometry args={[0.16, 14, 10]} /></mesh>
          </group>
        ))}
      </group>
      {loot && <><EyeRing get={() => s.mood.loot?.eye ?? 0} charge={() => s.mood.charge ?? 0} /><StolenGavel get={() => s.mood.loot?.core ?? 0} charge={() => s.mood.charge ?? 0} /></>}
      <group ref={head} position-y={4.72}>
        <group ref={rings} position-z={-0.72}>
          {Array.from({ length: 8 }, (_, i) => (
            <group key={i}><mesh geometry={geo.ring} rotation-z={(i * TAU) / 8 + 0.08} material={mat.light} /></group>
          ))}
        </group>
        <mesh geometry={geo.head} material={mat.shell} castShadow />
        <mesh geometry={geo.face}><meshBasicMaterial map={cv.tex} transparent toneMapped={false} /></mesh>
        {[-1, 1].map((d) => (
          <group key={d} position={[d * 1.68, 0, 0]} rotation-z={-d * Math.PI / 2}>
            <mesh geometry={geo.ear} material={mat.gold} castShadow />
            <mesh position-y={0.155} rotation-x={-Math.PI / 2} material={mat.light}><ringGeometry args={[0.18, 0.24, 32]} /></mesh>
          </group>
        ))}
        <group ref={beacon} visible={false} position-y={0.9}>
          <mesh geometry={geo.beacon} material={mat.lamp} />
          {[0, 1].map((i) => (
            <mesh key={i} rotation={[0, 0, i ? Math.PI / 2 : -Math.PI / 2]} position={[i ? 1.75 : -1.75, 0.06, 0]} material={mat.cone}>
              <primitive object={geo.sweep} attach="geometry" />
            </mesh>
          ))}
        </group>
        <group ref={hat} position={[-0.42, 1.12, 0.05]}>
          <mesh geometry={geo.hat} material={mat.navy} castShadow />
          <mesh geometry={geo.band} material={mat.gold} />
        </group>
      </group>
      {[0, 1].map((i) => (
        <group key={i} ref={(g) => { hands.current[i] = g }}>
          <mesh geometry={geo.glove} material={mat.glove} castShadow />
          <mesh position-y={-0.46} rotation-x={Math.PI / 2} material={mat.gold}><torusGeometry args={[0.27, 0.03, 8, 28]} /></mesh>
          {loot && <ClawGlove get={() => s.mood.loot?.gate ?? 0} />}
        </group>
      ))}
    </group>
  )
}
