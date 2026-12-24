/**
 * PV の大道具。撮影の台本（scripts/pv9/shots.mjs）から window.__set で使う。本番には入らない。
 *   shutter … 受付AIが下ろす「準備中」のシャッター。うしろから叩かれると、へこんで光がもれる
 *   patch   … 題字の「障害」に貼る「安定」の紙。はがれて、床に落ちる
 *   dust    … 巨獣が落ちてきたときの土けむり
 */
import {
  AdditiveBlending, BufferGeometry, CanvasTexture, Color, DirectionalLight, DoubleSide, Float32BufferAttribute, Group, HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, PointLight, Quaternion, RingGeometry, SRGBColorSpace,
  Sprite, SpriteMaterial, Vector3, type Scene,
} from 'three'
import { FONT } from '../raid/text'

const canvas = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!)
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; return t
}
const face = (g: CanvasRenderingContext2D, x: number, y: number, s: number, ink: string) => {
  g.strokeStyle = ink; g.lineWidth = s * 0.055; g.lineCap = 'round'
  g.beginPath(); g.roundRect(x - s * 0.62, y - s * 0.44, s * 1.24, s * 0.88, s * 0.24); g.stroke()
  for (const k of [-1, 1]) { g.beginPath(); g.arc(x + k * s * 0.24, y + s * 0.05, s * 0.11, Math.PI * 1.1, Math.PI * 1.9); g.stroke() }
  g.beginPath(); g.arc(x, y + s * 0.06, s * 0.1, Math.PI * 0.2, Math.PI * 0.8); g.stroke()
}
const clamp = (x: number) => Math.min(1, Math.max(0, x))
const smooth = (x: number) => { const t = clamp(x); return t * t * (3 - 2 * t) }

export interface Dent { x: number; y: number; r: number; depth: number; at: number }
// 絵は 1m＝2048/9.2 px。字の中心は、シャッターの中心から右へ 1.195m
const W = 11.6, H = 5.2, SLAT = 0.13, NX = 116, CW = Math.round((W * 2048) / 9.2), CX = Math.round(((W / 2 + 1.195) * 2048) / 9.2)
function shutter(scene: Scene, at: [number, number, number]) {
  const root = new Group(); root.name = 'pv-shutter'; root.position.set(...at); scene.add(root)
  // 横板 1 枚ごとに、山なりの断面を 4 点で作る
  const rows = Math.round(H / SLAT), ring: [number, number][] = []
  for (let r = 0; r < rows; r++) for (const [k, z] of [[0, 0], [0.12, 0.028], [0.5, 0.045], [0.88, 0.028]] as const) ring.push([(r + k) * SLAT, z])
  ring.push([H, 0])
  const pos: number[] = [], uv: number[] = [], idx: number[] = []
  for (const [y, z] of ring) for (let i = 0; i <= NX; i++) { pos.push((i / NX - 0.5) * W, y, z); uv.push(i / NX, y / H) }
  for (let j = 0; j < ring.length - 1; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i; idx.push(a, a + 1, a + NX + 2, a, a + NX + 2, a + NX + 1) }
  const geo = new BufferGeometry(); geo.setAttribute('position', new Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals()
  const rest = Float32Array.from(pos)
  const paint = canvas(CW, 1158, (g) => {
    const bg = g.createLinearGradient(0, 0, 0, 1158); bg.addColorStop(0, '#20407c'); bg.addColorStop(1, '#173064'); g.fillStyle = bg; g.fillRect(0, 0, CW, 1158)
    g.fillStyle = '#12a892'; g.fillRect(0, 1158 - 150, CW, 18)
    // 足もとの、黄と黒のしま
    g.save(); g.beginPath(); g.rect(0, 1158 - 62, CW, 62); g.clip(); g.fillStyle = '#ffd23c'; g.fillRect(0, 1096, CW, 62); g.fillStyle = '#1a2034'
    for (let x = -80; x < CW + 52; x += 92) { g.beginPath(); g.moveTo(x, 1158); g.lineTo(x + 46, 1158); g.lineTo(x + 108, 1096); g.lineTo(x + 62, 1096); g.fill() } g.restore()
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#f7f4ea'; g.font = `900 300px ${FONT}`; g.fillText('準備中', CX, 640)
    g.font = `900 62px ${FONT}`; g.fillStyle = '#8ff3e4'; g.fillText('この先の映像', CX, 430)
    face(g, CX, 900, 130, '#8ff3e4')
  })
  const leak = canvas(16, 1024, (g) => { g.fillStyle = '#000'; g.fillRect(0, 0, 16, 1024); g.fillStyle = '#fff'; for (let r = 0; r <= rows; r++) g.fillRect(0, 1024 - (r / rows) * 1024 - 1.5, 16, 3.4) })
  const mat = new MeshStandardMaterial({ map: paint, roughness: 0.46, metalness: 0.35, side: DoubleSide, emissive: new Color('#ff7a2a'), emissiveMap: leak, emissiveIntensity: 0 })
  const sheet = new Mesh(geo, mat); sheet.frustumCulled = false; root.add(sheet)
  const back = new Mesh(new PlaneGeometry(W * 1.6, H * 1.8), new MeshBasicMaterial({ color: '#02040a' })); back.position.set(0, H / 2, -0.9); root.add(back)
  const key = new DirectionalLight('#fff3e0', 2.1), sky = new HemisphereLight('#bcd8ff', '#33405c', 1.1), glow = new PointLight('#ff7a2a', 0, 9)
  key.position.set(at[0] - 2.4, at[1] + 4.6, at[2] + 5); key.target = sheet; glow.position.set(0, 0.5, 0.6); root.add(glow)
  scene.add(key, sky)
  const p = geo.getAttribute('position'), d0 = new Float32Array(p.count)
  return {
    root,
    /** open 0＝閉じている 1＝上がりきっている。t はミリ秒 */
    update(t: number, open: number, dents: Dent[], rattle = 0) {
      const live = dents.filter((d) => t >= d.at)
      back.visible = open < 0.02 // 閉まるまでは、窓の外を見せておく
      let flare = 0
      for (const d of live) flare += Math.exp(-(t - d.at) / 260) * d.depth
      for (let i = 0; i < p.count; i++) {
        const x = rest[i * 3], y = rest[i * 3 + 1]; let z = 0
        for (const d of live) {
          const dx = x - d.x, dy = (y - d.y) * 1.25, r = Math.hypot(dx, dy) / d.r, s = (t - d.at) / 1000
          const kick = Math.min(1, s / 0.045) * (1 + 0.5 * Math.exp(-s * 9) * Math.cos(s * 46)), crease = 1 + 0.16 * Math.cos(Math.atan2(dy, dx) * 5 + d.x * 7) * clamp(r)
          z += d.depth * kick * Math.exp(-((r * crease) ** 2) * 1.5) + 0.05 * Math.exp(-s * 6) * Math.sin(r * 9 - s * 40) * Math.exp(-r * 0.6)
        }
        d0[i] = z
        p.setXYZ(i, x, y + open * (H + 0.4), rest[i * 3 + 2] + z + rattle * 0.012 * Math.sin(y * 21 + t * 0.09))
      }
      p.needsUpdate = true; geo.computeVertexNormals()
      mat.emissiveIntensity = Math.min(3.2, flare * 5); glow.intensity = flare * 26
    },
    dispose() { root.removeFromParent(); key.removeFromParent(); sky.removeFromParent() },
  }
}

function patch(scene: Scene) {
  const w = 2.86, h = 1.46, geo = new PlaneGeometry(w, h, 24, 14), rest = Float32Array.from(geo.getAttribute('position').array)
  const map = canvas(1144, 584, (g) => {
    g.fillStyle = '#fbf7ea'; g.fillRect(0, 0, 1144, 584); g.strokeStyle = '#12a892'; g.lineWidth = 16; g.strokeRect(26, 26, 1092, 532)
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#0c8f7e'; g.font = `900 430px ${FONT}`; g.fillText('安定', 572, 312)
  })
  const root = new Group(); root.name = 'pv-patch'; scene.add(root)
  const paper = new Mesh(geo, new MeshBasicMaterial({ map, side: DoubleSide, toneMapped: false })); root.add(paper)
  const shade = new Mesh(new PlaneGeometry(w * 1.02, h * 1.04), new MeshBasicMaterial({ color: '#04081a', transparent: true, opacity: 0.45, depthWrite: false })); shade.position.set(0.05, -0.06, -0.02); root.add(shade)
  const tapes = [-1, 1].map((s) => { const m = new Mesh(new PlaneGeometry(0.5, 0.17), new MeshBasicMaterial({ color: '#ffd85a', transparent: true, opacity: 0.92, side: DoubleSide })); m.position.set(s * (w / 2 - 0.12), h / 2 - 0.05, 0.02); m.rotation.z = -s * 0.7; root.add(m); return m })
  root.visible = false
  const p = geo.getAttribute('position'), X = new Vector3(1, 0, 0), Z = new Vector3(0, 0, 1), tilt = new Quaternion()
  // 床に寝た向き：字の上を奥へ、少しななめに
  const flat = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.16).multiply(new Quaternion().setFromAxisAngle(X, -Math.PI / 2))
  return {
    root, tapes, w, h,
    /**
     * curl＝右上の角のめくれ、swing＝左上を軸に回った角度、lift＝看板から浮く量（左上は貼りついたまま）、press＝貼るときの押し。
     * land＝0〜1。左上もはがれて、ひらひら落ち、字を上にして床に寝る。floor＝床の高さ（看板のまん中を 0 とする）
     */
    pose(o: { curl?: number; swing?: number; lift?: number; press?: number; land?: number; floor?: number }) {
      const { curl = 0, swing = 0, lift = 0, press = 0, land = 0, floor = -2.1 } = o
      const cx = -w / 2 + 0.12, cy = h / 2 - 0.05, c = Math.cos(-swing), s = Math.sin(-swing), left = 1 - land
      for (let i = 0; i < p.count; i++) {
        const x = rest[i * 3], y = rest[i * 3 + 1], k = clamp((x / w + 0.5) * 0.6 + (y / h + 0.5) * 0.4 - (1 - curl)) / Math.max(0.001, curl)
        const free = land > 0 ? 1 : smooth((Math.hypot(x - cx, y - cy) - 0.1) / 1.4), wave = land > 0 && land < 1 ? 0.09 * left * Math.sin(x * 2.4 + land * 11) : 0
        p.setXYZ(i, x - k * k * curl * 0.5, y - k * k * curl * 0.35, k * k * curl * 0.9 + press * 0.25 * Math.cos((x / w) * 3) + lift * free * left + wave)
      }
      p.needsUpdate = true
      const x0 = cx - (cx * c - cy * s), y0 = cy - (cx * s + cy * c), e = land * land * (3 - 2 * land), out = 1 - left * left
      paper.quaternion.setFromAxisAngle(Z, -swing).slerp(flat, smooth((land - 0.06) / 0.88)); if (land > 0) paper.quaternion.multiply(tilt.setFromAxisAngle(X, 0.42 * left * Math.sin(land * 7.4)))
      paper.position.set(x0 + (-0.3 - x0) * e + 0.24 * left * Math.sin(land * 5.2), y0 + (floor + 0.03 - y0) * e, 0.01 + (0.99 + 0.3 * left) * out)
      tapes[1].visible = curl < 0.12; tapes[0].visible = land === 0
      // 影：貼ってあるあいだは看板に、落ちてからは床に
      shade.visible = swing < 0.05 || land > 0.2
      if (land > 0) { shade.position.set(paper.position.x, floor + 0.012, paper.position.z); shade.quaternion.copy(flat); shade.material.opacity = 0.5 * e } else { shade.position.set(0.05, -0.06, -0.02); shade.quaternion.identity(); shade.material.opacity = 0.45 }
    },
  }
}
/** 着地の土けむり。足もとから輪に広がる。age は着地からのミリ秒（負なら出さない） */
function dust(scene: Scene, n = 44) {
  const root = new Group(); root.name = 'pv-dust'; scene.add(root)
  const map = canvas(128, 128, (g) => { const f = g.createRadialGradient(64, 64, 3, 64, 64, 62); f.addColorStop(0, 'rgba(255,255,255,.95)'); f.addColorStop(0.42, 'rgba(255,255,255,.44)'); f.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = f; g.fillRect(0, 0, 128, 128) })
  const puffs = Array.from({ length: n }, (_, i) => {
    const h = (k: number) => { const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v) }
    const m = new Sprite(new SpriteMaterial({ map, color: new Color('#a9b8d4').lerp(new Color('#ffb27a'), h(2) * 0.6), transparent: true, depthWrite: false, opacity: 0 })); root.add(m)
    return { m, a: (i / n) * Math.PI * 2 + h(1) * 0.4, v: 1.8 + h(3) * 3.4, s: 0.9 + h(4) * 1.3, life: 700 + h(5) * 700, y: h(6) * 0.7 }
  })
  const ring = new Mesh(new RingGeometry(0.82, 1, 72), new MeshBasicMaterial({ color: '#ffcf9a', transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending })); ring.rotation.x = -Math.PI / 2; root.add(ring)
  return {
    root,
    update(age: number, x: number, y: number, z: number) {
      root.visible = age >= 0 && age < 1500; if (!root.visible) return
      root.position.set(x, y, z)
      const u = 1 - Math.exp(-age / 240)
      for (const p of puffs) {
        const r = 1.3 + p.v * u, s = p.s * (0.7 + 2 * u), k = age / p.life
        p.m.position.set(Math.cos(p.a) * r, 0.3 + p.y * u + u * 0.9, Math.sin(p.a) * r * 0.8); p.m.scale.set(s, s, 1)
        p.m.material.opacity = k < 1 ? 0.62 * (1 - k) ** 1.4 * Math.min(1, age / 34 + 0.3) : 0
      }
      const q = clamp(age / 460); ring.scale.setScalar(1.4 + 8 * (1 - (1 - q) ** 3)); ring.material.opacity = 0.85 * (1 - q) ** 2
    },
  }
}
const api = { shutter, patch, dust, smooth }
export type SetApi = typeof api
declare global { interface Window { __set?: SetApi } }
window.__set = api
