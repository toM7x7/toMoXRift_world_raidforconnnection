/**
 * PV に出る 4 人。撮影の台本から window.__cast で動かす（Cast.tsx が載せる）。
 * 姿勢は「時刻 → 姿勢」の関数で決まるので、同じ時刻なら同じ絵になる。揺れ骨だけは 1/60 秒ずつ順に進める。
 */
import {
  Color, Group, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Quaternion, Vector3, type Camera, type Object3D, type SkinnedMesh,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { beastMouth } from '../raid/Beast'
import { spots, targets } from '../raid/combat'
import { colors, glowMap } from '../raid/Relics'
import { Glow, IMPACT_MS, barrier, drawBeam, drawShot, flightMs, muzzle, type Shot } from './glow'
import { aimLights, newFlash, relight, setLook, type Flash, type Look } from './light'
import { ATTACK, MOVES, birdTake, runMove, softTake, type ActorId, type Card, type Env } from './moves'
import { BONES, DEG, IX, N, PI, Pose, Poser, Skel, clamp, hash, keys, lerp, smooth, type V3 } from './pose'
import { Gear, PALM, SIZE, holdAt, tipOf, type Held } from './props'
import { VRMAnimationLoaderPlugin, VRMLoaderPlugin, VRMUtils, type VRM, type VRMAnimation } from './vrm.mjs'

const HERE = '/output/pv9/cast/'
/** 読みこむ VRM。人を新しい剣士にするときは、human の行を 'hero.vrm' にする */
const FILE: Record<ActorId, string> = {
  human: 'hero.vrm', // 自作の「ゴーグルの剣士」
  neo: 'neo.vrm', // もちスライム（空色に塗りかえる）
  cat: 'cat.vrm', // 鏡餅・あしつき
  bird: 'bird.vrm',
}
export const IDS: ActorId[] = ['human', 'neo', 'cat', 'bird']
/** 体ごとの決まり */
interface Body {
  /** 合う版の順 */
  takes: string[]
  /** 足うらの点（休みの姿勢、左足の側。右は写す）。足のない体は服のすそ */
  soles: [string, V3][]
  /** 跳ぶ高さの倍率（頭身が低いと VRMA の跳びが小さくなるため）と、床との最小のすきま */
  air: number; clear: number
  card: Card
  /** 足もとの影の大きさ、光の大きさ */
  shade: number; glow: number
  /** 弾む体。背の高さの倍率、揺れ骨のかたさ、材質の塗りかえ（名前 → 明るい色・陰の色）、ゼリーのつや */
  soft?: { grow: number; tint?: Record<string, [string, string]>; gel?: number }
}
const BODY: Record<ActorId, Body> = {
  human: { takes: ['female004', 'standard'], soles: [], air: 1, // 足うらは fit() が靴の形から測る
    clear: 0, card: 'exec', shade: 1.25, glow: 1 },
  neo: { takes: ['standard'], soles: [['hips', [0.17, 0, 0.17]], ['hips', [0.17, 0, -0.17]]], air: 4.2, clear: 0, card: 'user', shade: 1.35, glow: 0.85, soft: { grow: 0.97, tint: { slime_mochi: ['#8cf3ff', '#7c98f6'], slime_face: ['#36222c', '#241620'] }, gel: 1 } },
  cat: { takes: ['standard'], soles: [['leftFoot', [0.165, 0.008, -0.08]], ['leftFoot', [0.165, 0.008, 0.14]]], air: 3, clear: 0, card: 'remote', shade: 1.35, glow: 0.9, soft: { grow: 1.14 } },
  bird: { takes: ['standard'], soles: [['leftFoot', [0.107, 0.001, -0.05]], ['leftFoot', [0.115, 0.001, 0.10]]], air: 1.7, clear: 0, card: 'repair', shade: 1.05, glow: 0.85 },
}

type Track = [number, ArrayLike<number>, ArrayLike<number>]
/** VRMA 1 つの、足うらの高さ・跳んでいる高さ（どちらも体の寸法のまま）・着地の時刻（秒） */
interface Rise { low: Float32Array; up: Float32Array; downs: number[] }
interface Take { len: number; rot: Track[]; ht: ArrayLike<number>; hv: ArrayLike<number>; rest: number }
/** 使える VRMA の決まり。hits は放つ・着地する時刻（秒） */
const TAKES: Record<string, { note: string; hits?: number[]; flip?: boolean }> = {
  hero: { note: '跳んで片膝で着地し、顔を上げる（右こぶし）', hits: [1.85] }, heroL: { note: '跳んで片膝で着地し、顔を上げる（左こぶし）', hits: [1.85] },
  heroSpin: { note: '高く 1 回転して片膝で着地', hits: [1.87] }, heroSlow: { note: '低く 1 回転して、ゆっくり着地', hits: [1.98] },
  heroBlast: { note: '着地してから、手のひらで放つ', hits: [1.85] }, heroBlastFast: { note: '高く跳んで着地、手のひらで放つ（速い）', hits: [1.87] },
  tuck: { note: '抱え込みジャンプ' }, tuckFast: { note: '速く低い抱え込みジャンプ' }, boost: { note: '二段ジャンプ' }, boostHigh: { note: '高い二段ジャンプ' }, star: { note: '大の字ジャンプ' },
  flip: { note: '前方宙返り', flip: true }, backflip: { note: '後方宙返り', flip: true }, backflipFast: { note: '速く低い後方宙返り', flip: true }, spinAir: { note: '空中で 1 回転' }, airKick: { note: '空中で蹴る' },
  float: { note: '浮かんで止まる' }, floatBlast: { note: '浮かんで、両手で放つ' }, floatGuard: { note: '浮かんで、片手で防ぐ' }, stagger: { note: '横によろけて立て直す' },
  comet: { note: '跳んで、光の玉を投げおろす' }, cometFast: { note: '跳んで、光の玉を投げる（速い）' }, spike: { note: '跳んで打ちおろす' }, duckL: { note: '左へかがんでよける' }, duckR: { note: '右へかがんでよける' },
  brace: { note: '高く構えて、両手で防ぐ' }, braceFast: { note: '両手で防ぐ（速い）' }, dodgeR: { note: '右へよける' }, dodgeL: { note: '左へよける（速い）' },
  glide: { note: '跳んで、拳を伸ばして水平に飛ぶ' }, glideL: { note: '跳んで水平に飛ぶ（左の拳）' }, glideRoll: { note: '水平に飛んで、きりもみ' }, airdash: { note: '跳んで横へ飛びだす' }, airdashL: { note: '跳んで横へ飛びだす（左）' },
  release: { note: '飛びだして、右で溜めて両手を前に出し、また飛ぶ' }, skyRun: { note: '空中を全力で走る' }, skyRunFast: { note: '空中を全力で走る（速い）' },
  cheer: { note: '跳んで喜ぶ' }, cheerL: { note: '跳んで喜ぶ（左）' }, cheerHigh: { note: '高く跳んで喜ぶ' }, spinKick: { note: '跳んで回し蹴り' }, shock: { note: '驚いてのけぞる' }, jump: { note: 'その場で跳ぶ' },
}

export type Target = V3 | number[] | 'boss' | 'cam' | 'meet' | ActorId
export interface PlayOptions { at?: number; speed?: number; from?: number; loop?: boolean; fade?: number; root?: boolean; mirror?: boolean; hold?: boolean }
interface Play extends Required<PlayOptions> { clip: string }
export interface FireOptions { at?: number; until?: number; to?: Target; every?: number; beam?: boolean; size?: number; /** 撃つ人への照り返しの強さ（ふつう 1） */ lit?: number; /** 光の色と形。書かなければ持っている装備 */ card?: Card }
interface Volley { at: number; until: number; to: Target; every: number; beam: boolean; size: number; lit: number; card: Card; shots: Map<number, Shot> }
export type PathKey = readonly [ms: number, x: number, y: number, z: number, yaw?: number | null]

const m4 = new Matrix4(), tmp = new Vector3(), tmp2 = new Vector3(), tips = [new Vector3(), new Vector3()], qa = new Quaternion(), qb = new Quaternion(), UP = new Vector3(0, 1, 0)
const heldPair = (): Held[] => [0, 1].map(() => ({ p: new Vector3(), q: new Quaternion(), s: 1 }))

class Actor {
  readonly body: Body
  readonly group = new Group()
  readonly skel: Skel; readonly poser: Poser
  readonly flash: Flash
  /** 弾む体の、つぶす前の置き方（向きと背の高さ） */
  private readonly plain = new Matrix4()
  /** 弾む体の揺れ骨の基準。腰と一緒に回る（向きが変わっただけでは揺れない。跳ねた・踏みこんだ分だけ揺れる） */
  private readonly calm = new Group()
  private readonly bones: (Object3D | null)[]; private readonly hipRest: Vector3; private readonly sx: number
  private readonly gears = new Map<Card, Gear>()
  private readonly shade: Mesh
  private readonly pool = Array.from({ length: 10 }, () => new Pose()); private used = 0
  readonly pose = new Pose()
  readonly held = heldPair(); private readonly sample2 = heldPair()
  // 台本で決める物
  base = { x: 0, y: 0, z: 0, yaw: 0, scale: 1, visible: true }
  keys: PathKey[] = []; private open = false; private table: { t0: number; dt: number; s: number[] } | null = null
  plays: Play[] = []; looks: { at: number; fade: number; to: Target | null }[] = []; cards: { at: number; card: Card | null }[] = []
  volleys: Volley[] = []; faces: Record<string, number> = {}; talks: [number, number][] = []; struck: number[] = []
  private last = 0; private acc = 0; private readonly before = new Vector3(); private fresh = true
  private readonly lows = new Map<string, Rise>()

  constructor(readonly id: ActorId, readonly vrm: VRM, readonly takes: Record<string, Take>, private readonly owner: Troupe) {
    this.body = BODY[id]; this.flash = newFlash(this.body.soft?.gel)
    this.sx = vrm.meta.metaVersion === '0' ? -1 : 1
    this.bones = BONES.map((b) => vrm.humanoid.getNormalizedBoneNode(b))
    this.group.name = 'pv-' + id; this.group.add(vrm.scene)
    const soft = this.body.soft
    if (soft) {
      this.group.add(this.calm); vrm.scene.scale.setScalar(soft.grow); vrm.scene.updateMatrix(); this.plain.copy(vrm.scene.matrix); vrm.scene.matrixAutoUpdate = false
      // 揺れは、走った速さではなく姿勢の変わりかたにだけ反応させる（速く動くと体がちぎれて見えるため）
      for (const j of vrm.springBoneManager?.joints ?? []) { const far = /_(base|sway)_/.test(j.bone.name); j.center = this.calm; j.settings.stiffness *= far ? 6 : 1.6; j.settings.dragForce = far ? 0.25 : 0.18 }
      for (const m of vrm.materials ?? []) { const c = soft.tint?.[m.name.replace(' (Outline)', '')]; if (c) { m.uniforms?.litFactor?.value.set(c[0]); m.uniforms?.shadeColorFactor?.value.set(c[1]) } }
    }
    this.group.updateMatrixWorld(true)
    const rest: Record<string, Vector3> = {}
    this.bones.forEach((b, i) => { if (b) rest[BONES[i]] = b.getWorldPosition(new Vector3()) })
    const shoe = id === 'human' ? fit(vrm, rest) : null
    if (shoe?.fist) PALM.human = shoe.fist
    const soles = (shoe?.soles ?? this.body.soles).flatMap(([b, p]): [string, V3][] => [[b, p], [b.replace('left', 'right'), [-p[0], p[1], p[2]]]])
    this.skel = new Skel(rest, soles); this.poser = new Poser(this.skel)
    this.hipRest = vrm.humanoid.getNormalizedBoneNode('hips')!.position.clone()
    vrm.humanoid.autoUpdateHumanBones = true
    if (vrm.lookAt) vrm.lookAt.autoUpdate = false
    vrm.scene.traverse((o) => { o.frustumCulled = false; if ((o as Mesh).isMesh) (o as Mesh).raycast = () => {} })
    relight(vrm.scene, this.flash)
    this.shade = new Mesh(new PlaneGeometry(), new MeshBasicMaterial({ map: owner.soft, color: '#01030c', transparent: true, depthWrite: false, toneMapped: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2 }))
    this.shade.rotation.x = -PI / 2; this.shade.raycast = () => {}; this.shade.renderOrder = 3
    this.cards = [{ at: -1e9, card: this.body.card }]
    for (const name of Object.keys(takes)) this.lows.set(name, this.measure(takes[name], !!TAKES[name]?.flip))
  }

  // ------------------------------------------------ 時刻 → 場所
  /** 1 つ目と最後のキーで止まらずに通りぬけるなら open */
  setPath(ks: PathKey[], open: boolean) {
    this.keys = [...ks].sort((a, b) => a[0] - b[0]); this.open = open; this.table = null
    if (this.keys.length < 2) return
    const t0 = this.keys[0][0], t1 = this.keys[this.keys.length - 1][0], n = clamp(Math.ceil((t1 - t0) / 8), 1, 20000), s = [0], a = new Vector3(), b = new Vector3()
    this.spot(t0, a)
    for (let i = 1; i <= n; i++) { this.spot(t0 + ((t1 - t0) * i) / n, b); s.push(s[i - 1] + Math.hypot(b.x - a.x, b.z - a.z)); a.copy(b) }
    this.table = { t0, dt: (t1 - t0) / n, s }
  }
  spot(T: number, out: Vector3) {
    const k = this.keys
    if (!k.length) return out.set(this.base.x, this.base.y, this.base.z)
    if (k.length === 1) return out.set(k[0][1], k[0][2], k[0][3])
    let ks = k.map((p) => [p[0], p[1], p[2], p[3]] as [number, number, number, number])
    if (this.open) { // 両はしに、同じ速さで続く点を足す
      const e = (p: number[], q: number[]) => p.map((v, i) => 2 * v - q[i]) as [number, number, number, number], n = ks.length
      ks = [e(ks[0], ks[1]), ...ks, e(ks[n - 1], ks[n - 2])]
      T = clamp(T, k[0][0], k[k.length - 1][0])
    }
    const v = keys(T, ks)
    return out.set(v[0], v[1], v[2])
  }
  yaw(T: number) {
    const k = this.keys
    if (!k.length) return this.base.yaw
    let i = 0; while (i < k.length - 1 && T >= k[i + 1][0]) i++
    const j = Math.min(i + 1, k.length - 1), a = k[i][4], b = k[j][4]
    if (a == null || b == null) { // 進む向き
      const t = clamp(T, k[0][0] + 1, k[k.length - 1][0] - 1); this.spot(t - 20, tmp); this.spot(t + 20, tmp2); tmp2.sub(tmp)
      return Math.hypot(tmp2.x, tmp2.z) > 1e-4 ? -Math.atan2(tmp2.x, -tmp2.z) : a ?? b ?? this.base.yaw
    }
    let d = (b - a) % (2 * PI); if (d > PI) d -= 2 * PI; if (d < -PI) d += 2 * PI
    return a + d * smooth(k[i][0], k[j][0], T)
  }
  travel(T: number) {
    const t = this.table; if (!t) return 0
    const x = clamp((T - t.t0) / t.dt, 0, t.s.length - 1), i = Math.min(Math.floor(x), t.s.length - 2)
    return lerp(t.s[i], t.s[i + 1], x - i) / this.base.scale
  }
  speed(T: number) { return ((this.travel(T + 8) - this.travel(T - 8)) / 16) * 1000 }

  // ------------------------------------------------ 時刻 → 姿勢
  cardAt(T: number) { let c = this.cards[0]; for (const k of this.cards) if (k.at <= T) c = k; return c }
  private env(t: number, T: number): Env {
    return { id: this.id, card: this.cardAt(T).card, t, T: T / 1000, travel: this.travel(T), speed: this.speed(T), aim: this.aim(T), seed: IDS.indexOf(this.id) * 0.37 + 0.11 }
  }
  /** 狙う向き（足もとの座標）。撃つ相手 → 見ている相手 → 正面のやや上 */
  private aim(T: number): V3 {
    const d = tmp.set(0, 0.34, 0.94), yaw = this.yaw(T) + PI, at = this.spot(T, new Vector3()); at.y += this.skel.H * 1.3 * this.base.scale
    const lean = (to: Target, w: number) => { const g = this.owner.point(to); if (!g || w <= 0) return; tmp2.subVectors(g, at).applyAxisAngle(UP, -yaw).normalize(); d.lerp(tmp2, w).normalize() }
    for (const l of this.looks) if (l.at <= T && l.to) lean(l.to, smooth(l.at, l.at + l.fade, T))
    for (const v of this.volleys) lean(v.to, smooth(v.at - 380, v.at - 80, T) * (1 - smooth(v.until + 200, v.until + 650, T)))
    const a = clamp(Math.atan2(d.x, d.z), -55 * DEG, 55 * DEG), h = Math.asin(clamp(d.y, -0.45, 0.86)), c = Math.cos(h)
    return [Math.sin(a) * c, Math.sin(h), Math.cos(a) * c]
  }
  length(clip: string) { return this.takes[clip]?.len ?? MOVES[clip]?.len ?? 1 }
  private take() { return this.pool[this.used++] ?? new Pose() }
  /** 動き 1 つの、中の時刻 t の姿勢。装備の場所まで決める */
  private sample(k: { clip: string; root: boolean; mirror: boolean }, t: number, T: number, out: Pose) {
    const e = this.env(t, T), a = this.takes[k.clip]
    if (a) this.vrma(k.clip, a, clamp(t, 0, a.len), out, k.root, e)
    else {
      runMove(MOVES[k.clip] ?? MOVES.ready, this.poser, out, e)
      const low = this.skel.lowest(out) - this.body.clear
      if (low < 0) { out.hips.y -= low; if (out.prop.free && !this.body.soft) out.prop.p.y -= low }
      out.foot = Math.max(0, low)
    }
    if (k.mirror) out.mirror()
    if (e.card && e.card !== 'exec' && (!out.prop.free || k.mirror)) {
      this.skel.fk(out, IX.leftThumbMetacarpal); out.prop.free = false
      const h = this.sample2; holdAt(this.id, e.card, this.skel, out, T, h)
      out.prop.p.copy(h[0].p); out.prop.q.copy(h[0].q); out.prop.s = h[0].s; out.prop.free = true
      if (e.card === 'remote') { out.nock = 0; out.draw = 0 }
    }
    return out
  }
  private vrma(name: string, a: Take, t: number, out: Pose, root: boolean, e: Env) {
    const m = this.lows.get(name)!, n = m.low.length - 1, look = (l: Float32Array, s: number) => { const x = clamp(s / a.len) * n, i = Math.min(Math.floor(x), n - 1); return lerp(l[i], l[i + 1], x - i) }
    const low = look(m.low, t), up = look(m.up, t) * this.body.air
    if (this.id === 'bird' || this.body.soft) {
      const raw = this.raw(a, t, this.take()), flip = !!TAKES[name]?.flip
      let lift = 0
      if (this.body.soft) {
        let down = -1; for (const s of m.downs) if (s <= t) down = t - s
        softTake(this.poser.start(out), e, raw, up, ((look(m.up, t + 0.016) - look(m.up, t - 0.016)) / 0.032) * this.body.air, down, flip); out.foot = up
      } else {
        const h = flip ? Math.max(0, raw.hips.y) * 2.2 : up, over = flip && h > 0.02
        birdTake(this.poser.start(out), e, raw, h, over); out.hips.x = out.hips.z = 0
        out.hips.y += lift = h - (over ? 0 : this.skel.lowest(out))
      }
      const x = root ? raw.hips.x : 0, z = root ? raw.hips.z : 0
      out.hips.x += x; out.hips.z += z; if (out.prop.free) out.prop.p.add(tmp.set(x, lift, z))
      return
    }
    this.raw(a, t, out); out.tilt = 1
    if (!root) out.hips.x = out.hips.z = 0
    // 立っている間は足うらを床へ。跳んでいる間は、跳んだ分だけ上げる
    out.hips.y += up - low + this.body.clear
  }
  private raw(a: Take, t: number, out: Pose) {
    out.reset()
    for (const [i, ts, vs] of a.rot) {
      if (ts.length < 2) { out.q[i].set(vs[0], vs[1], vs[2], vs[3]); continue } // 動かない骨はキーが 1 つだけ
      const j = at(ts, t), u = (t - ts[j]) / (ts[j + 1] - ts[j] || 1)
      out.q[i].set(vs[j * 4], vs[j * 4 + 1], vs[j * 4 + 2], vs[j * 4 + 3]).slerp(qa.set(vs[j * 4 + 4], vs[j * 4 + 5], vs[j * 4 + 6], vs[j * 4 + 7]), clamp(u))
    }
    const j = at(a.ht, t), u = clamp((t - a.ht[j]) / (a.ht[j + 1] - a.ht[j] || 1)), H = this.skel.H, v = (k: number) => lerp(a.hv[j * 3 + k], a.hv[j * 3 + 3 + k], u) / a.rest
    out.hips.set(v(0) * H, (v(1) - 1) * H, v(2) * H)
    this.skel.fold(out)
    return out
  }
  /** 足うらの高さと、跳んでいる高さ・着地の時刻を、先に全部測っておく */
  private measure(a: Take, flip: boolean): Rise {
    const n = Math.max(2, Math.ceil(a.len * 40)), low = new Float32Array(n), up = new Float32Array(n), downs: number[] = [], p = new Pose(), dead = 0.03 * this.skel.H, soft = this.body.soft
    // 弾む体は、すそではなく足の骨で測る（すそは腰と一緒に傾くため）
    const points = soft ? ['leftFoot', 'rightFoot'].map((b): [number, Vector3] => [IX[b], new Vector3(0, -this.skel.rest[IX[b]].y, 0)]) : undefined
    for (let i = 0, top = 0; i < n; i++) {
      this.raw(a, (a.len * i) / (n - 1), p); low[i] = this.skel.lowest(p, points)
      up[i] = soft && flip ? Math.max(0, p.hips.y) : Math.max(0, low[i] - low[0] - dead)
      if (up[i] > 0) top = Math.max(top, up[i]); else { if (top * this.body.air > 0.05) downs.push((a.len * i) / (n - 1)); top = 0 }
    }
    return { low, up, downs }
  }
  private one(i: number, T: number, out: Pose) {
    const k = this.plays[i]
    if (!k) return this.sample({ clip: 'ready', root: true, mirror: false }, T / 1000, T, out)
    const t = ((T - k.at) / 1000) * k.speed + k.from, len = this.length(k.clip)
    this.sample(k, k.loop ? t : Math.min(t, len - 1e-3), T, out)
    if (!k.loop && !k.hold) {
      const w = smooth(len - 0.38 * k.speed, len, t)
      if (w > 0) out.mix(out, this.sample({ clip: 'ready', root: true, mirror: false }, T / 1000, T, this.take()), w)
    }
    return out
  }
  /** 重なった動きをなめらかにつなぐ */
  private chain(i: number, T: number, out: Pose, depth = 0): Pose {
    this.one(i, T, out)
    const k = this.plays[i]; if (!k || depth > 3) return out
    const w = k.fade > 0 ? smooth(0, k.fade, T - k.at) : 1
    if (w < 1) out.mix(out, this.chain(i - 1, T, this.take(), depth + 1), 1 - w)
    return out
  }
  poseAt(T: number, out: Pose) {
    this.used = 0
    let i = this.plays.length - 1; while (i >= 0 && this.plays[i].at > T) i--
    this.chain(i, T, out)
    this.gaze(T, out)
    this.skel.fk(out, IX.leftThumbMetacarpal)
    return out
  }
  /** 顔を、見る相手へ向ける */
  eyes = { yaw: 0, pitch: 0 }
  private gaze(T: number, p: Pose) {
    this.eyes.yaw = this.eyes.pitch = 0
    let w = 0; const goal = tmp2.set(0, 0, 1), s = this.skel, yaw = this.yaw(T) + PI
    s.fk(p, IX.head + 1)
    const eye = new Vector3().copy(s.wp[IX.head]); eye.y += 0.06; eye.multiplyScalar(this.base.scale).applyAxisAngle(UP, yaw).add(this.spot(T, new Vector3()))
    for (const l of this.looks) {
      if (l.at > T) continue
      const k = smooth(l.at, l.at + l.fade, T), g = l.to && this.owner.point(l.to)
      if (g) { const d = new Vector3().subVectors(g, eye).applyAxisAngle(UP, -yaw).normalize(); if (w <= 0) goal.copy(d); else goal.lerp(d, k).normalize() }
      w = lerp(w, g ? 1 : 0, k)
    }
    w *= p.gaze; if (w <= 0.001) return
    if (this.body.soft) { // 首がほとんど無いので、体ごと向ける。見上げるときは反る
      const q = s.wq[0], now = Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.x * q.x + q.y * q.y)), turn = (clamp(Math.atan2(goal.x, goal.z), -72 * DEG, 72 * DEG) - now) * w, part = this.id === 'cat' ? 0.45 : 1
      p.q[0].premultiply(qa.setFromAxisAngle(UP, turn * part)); p.lean[1] -= 0.28 * w * clamp(goal.y, -0.4, 0.9)
      if (part < 1) p.q[IX.head].premultiply(qa.setFromAxisAngle(UP, turn))
      return
    }
    const c = s.has[IX.upperChest] ? IX.upperChest : IX.chest
    const d = goal.applyQuaternion(qa.copy(s.wq[c]).invert()), y = Math.atan2(d.x, d.z), x = -Math.asin(clamp(d.y, -1, 1))
    const yy = clamp(y, -68 * DEG, 68 * DEG), xx = clamp(x, -58 * DEG, 42 * DEG), roll = 0
    qa.setFromAxisAngle(UP, yy).multiply(qb.setFromAxisAngle(tmp.set(1, 0, 0), xx)).multiply(qb.setFromAxisAngle(tmp.set(0, 0, 1), roll))
    p.q[IX.neck].slerp(qb.identity().slerp(qa, 0.4), w); p.q[IX.head].slerp(qb.identity().slerp(qa, 0.6), w)
    this.eyes.yaw = clamp((y - yy) / DEG, -18, 18) * w; this.eyes.pitch = clamp((x - xx) / DEG, -12, 12) * w
  }
  /** 足もとの座標 → 世界 */
  world(T: number, p: Vector3) { return p.multiplyScalar(this.base.scale).applyAxisAngle(UP, this.yaw(T) + PI).add(this.spot(T, tmp)) }
  private readonly probe = new Pose()
  /** 時刻 T に、装備の光が出る場所（世界） */
  tip(T: number, out: Vector3, which = -1) {
    const card = this.cardAt(T).card; this.poseAt(T, this.probe)
    if (!card) return this.world(T, out.copy(this.skel.wp[IX.rightHand]))
    const h = this.sample2; holdAt(this.id, card, this.skel, this.probe, T, h)
    const size = SIZE[this.id][card]
    tipOf(card, h[0], size, out)
    if (card === 'exec') { const b = tipOf(card, h[1], size, new Vector3()); if (which < 0) { if (b.z > out.z) out.copy(b) } else if (which === 1) out.copy(b) }
    return this.world(T, out)
  }

  // ------------------------------------------------ 毎コマ
  update(T: number, scene: Object3D) {
    const { vrm, group } = this, b = this.base, show = b.visible
    group.visible = this.shade.visible = show
    if (!group.parent) scene.add(group, this.shade)
    const card = this.cardAt(T)
    for (const [c, g] of this.gears) if (!show || c !== card.card) for (const o of g.hold) o.visible = false
    if (!show) { this.last = T; return }
    this.poseAt(T, this.pose)
    this.spot(T, group.position); group.rotation.y = this.yaw(T) + PI; group.scale.setScalar(b.scale)
    this.fingers(this.pose, card.card)
    this.write(this.pose)
    // 顔
    const x = vrm.expressionManager
    if (x) {
      const seed = IDS.indexOf(this.id) * 17, n = Math.floor(T / 2600 + hash(seed)), close = (T / 2600 + hash(seed) - n) * 2600 - 900 - 1300 * hash(n + seed)
      const f: Record<string, number> = { blink: close > 0 && close < 150 ? Math.sin((PI * close) / 150) : 0, ...this.faces }
      for (const [t0, t1] of this.talks) if (T >= t0 && T <= t1) f.aa = 0.35 + 0.65 * Math.abs(Math.sin((T - t0) / 62) * Math.sin((T - t0) / 171 + seed))
      for (const name of ['blink', 'aa', 'ih', 'ou', 'ee', 'oh', 'happy', 'angry', 'sad', 'relaxed', 'Surprised']) if (x.getExpression(name)) x.setValue(name, f[name] ?? 0)
    }
    if (vrm.lookAt) { vrm.lookAt.yaw = this.eyes.yaw; vrm.lookAt.pitch = this.eyes.pitch }
    group.updateMatrixWorld(true); vrm.humanoid.update(); vrm.lookAt?.update(0); vrm.expressionManager?.update()
    // 揺れ骨は 1/60 秒ずつ。離れた所へ移したときは、揺れを止めて置きなおす
    const jump = this.fresh || group.position.distanceTo(this.before) > 1.2 || T < this.last || T - this.last > 400
    this.before.copy(group.position); this.fresh = false
    const s = vrm.springBoneManager
    if (s) {
      if (!jump && this.body.soft && this.pose.gaze < 0.98) { s.reset(); this.acc = 0 } // 宙返りの間は揺らさない
      else if (jump) { vrm.scene.updateMatrixWorld(true); s.reset(); this.acc = 0; for (let i = 0; i < 20; i++) s.update(1 / 60) }
      else { this.acc += (T - this.last) / 1000; for (let i = 0; this.acc >= 1 / 60 && i < 6; i++, this.acc -= 1 / 60) s.update(1 / 60) }
    }
    this.last = T
    // 影
    const h = Math.max(0, this.pose.hips.y * b.scale + group.position.y), k = 1 / (1 + 0.9 * h)
    this.shade.position.set(0, 0, 0).copy(this.world(T, tmp2.set(this.pose.hips.x, 0, this.pose.hips.z))).setY(0.016)
    this.shade.scale.setScalar((this.body.shade * b.scale * (1 + 0.35 * h)) / Math.sqrt(this.pose.sq)); (this.shade.material as MeshBasicMaterial).opacity = 0.92 * k
    this.carry(T, card, scene)
  }
  private write(p: Pose) {
    for (let i = 0; i < N; i++) { const b = this.bones[i], q = p.q[i]; if (b) b.quaternion.set(q.x * this.sx, q.y, q.z * this.sx, q.w) }
    const h = p.hips, k = 1 / (this.body.soft?.grow ?? 1); this.bones[0]!.position.set(this.hipRest.x + h.x * this.sx * k, this.hipRest.y + h.y * k, this.hipRest.z + h.z * this.sx * k)
    if (this.body.soft) { this.vrm.scene.matrix.multiplyMatrices(p.jelly(m4), this.plain); this.vrm.scene.matrixWorldNeedsUpdate = true; this.calm.quaternion.copy(p.q[0]) }
  }
  /** 指。武器を持つ手は握る */
  private fingers(p: Pose, card: Card | null) {
    if (!this.skel.has[IX.leftIndexProximal]) return
    const hold = [card === 'exec' || card === 'remote', card === 'exec' || card === 'repair']
    for (let h = 0; h < 2; h++) {
      let g = p.grip[h]; if (hold[h]) g = 1
      if (g < 0) continue
      const side = h ? 'right' : 'left', k = h ? -1 : 1
      const bend = (name: string, x: number, y: number, z: number) => p.q[IX[side + name]].setFromAxisAngle(tmp.set(0, 0, 1), z * DEG * k).premultiply(qa.setFromAxisAngle(UP, y * DEG * k)).premultiply(qa.setFromAxisAngle(tmp.set(1, 0, 0), x * DEG))
      ;['Index', 'Middle', 'Ring', 'Little'].forEach((f, i) => {
        const m = lerp(6 + i * 3, 74, g), sp = (1.4 - i) * 5 * (1 - g)
        bend(f + 'Proximal', 0, -sp, -m); bend(f + 'Intermediate', 0, 0, -lerp(10 + i * 3, 86, g)); bend(f + 'Distal', 0, 0, -lerp(6 + i * 2, 48, g))
      })
      bend('ThumbMetacarpal', 18 * g, 14 * g, -8 * g); bend('ThumbProximal', 0, 26 * g, -14 * g); bend('ThumbDistal', 0, 42 * g, 0)
    }
  }
  /** 装備を持たせる。持ちかえた瞬間は光って現れる */
  private carry(T: number, now: { at: number; card: Card | null }, scene: Object3D) {
    const card = now.card; if (!card) return
    let g = this.gears.get(card)
    if (!g) { g = new Gear(card, SIZE[this.id][card]); this.gears.set(card, g); for (const o of g.hold) scene.add(o) }
    holdAt(this.id, card, this.skel, this.pose, T, this.held)
    const age = T - now.at, pop = now.at < -1e8 ? 1 : age < 190 ? smooth(0, 130, age) * (1 + 0.28 * Math.sin(PI * clamp(age / 190))) : 1, yaw = qb.setFromAxisAngle(UP, this.yaw(T) + PI)
    g.hold.forEach((o, i) => {
      const h = this.held[i]
      o.visible = pop > 0.01; this.world(T, o.position.copy(h.p)); o.quaternion.copy(yaw).multiply(h.q); o.scale.setScalar(Math.max(0.01, g!.size * h.s * this.base.scale * pop))
    })
    g.string01(this.pose.draw, this.pose.nock)
    const burst = Math.exp(-Math.max(0, age) / 160) * (now.at < -1e8 ? 0 : 1)
    g.shine(clamp(0.34 + 0.05 * Math.sin(T / 160) + 0.6 * burst + 0.45 * this.lit))
    if (burst > 0.02) for (const h of g.hold) { this.owner.glow.dot(h.position, 2.2 * g.size * this.base.scale, colors[card], burst); if (age < 260) this.owner.glow.hoop(h.position, g.size * this.base.scale * lerp(0.5, 1.9, 1 - (1 - age / 260) ** 2), '#f3ffff', 0.7 * (1 - age / 260) ** 1.5) }
  }
  lit = 0
  /** いま撃っている強さ 0〜1 */
  busy(T: number) { let k = 0; for (const v of this.volleys) k = Math.max(k, smooth(v.at, v.at + 200, T) * (1 - smooth(v.until + 300, v.until + 800, T))); return this.base.visible ? k : 0 }
  /** 撃つ光・刃の軌跡・光の壁 */
  effects(T: number, glow: Glow, camera: Camera) {
    const sum = new Color(0, 0, 0), S = this.base.scale * this.body.glow, own = this.cardAt(T).card
    let near: Vector3 | null = null, bright = 0
    const share = this.owner.share, [ox, oy] = SPREAD[this.id]
    for (const v of this.volleys) {
      const base = colors[v.card]
      if (v.beam) {
        const k = smooth(v.at, v.at + 150, T) * (1 - smooth(v.until, v.until + 170, T)); if (k <= 0) continue
        const from = this.tip(T, new Vector3()), to = this.owner.point(v.to)?.clone(); if (!to) continue
        if (v.to === 'boss') { to.x += ox * 0.7; to.y += oy * 0.7 }
        if (this.base.visible) drawBeam(glow, v.card, from, to, T, k, v.size * S, IDS.indexOf(this.id) * 2.1, share)
        near = from; bright = Math.max(bright, k); sum.add(new Color(base).multiplyScalar(1.5 * k * v.lit)); continue
      }
      const last = Math.min(Math.floor((T - v.at) / v.every), Math.ceil((v.until - v.at) / v.every) - 1)
      for (let i = Math.max(0, last - 9); i <= last; i++) {
        const t0 = v.at + i * v.every, age = T - t0
        let s = v.shots.get(i)
        if (!s) {
          const goal = this.owner.point(v.to)?.clone(); if (!goal) continue
          const from = this.tip(t0, new Vector3()), seed = i * 1.37 + IDS.indexOf(this.id) * 7.3 + 1
          const d = from.distanceTo(goal)
          if (v.to === 'boss') goal.add(tmp.set(ox + (hash(seed) - 0.5) * 1.1, oy + (hash(seed + 9) - 0.5) * 1.3, 0))
          s = { card: v.card, from, to: goal, t0, fly: flightMs(v.card, d), seed, size: v.size * S }
          v.shots.set(i, s)
        }
        if (age > s.fly + IMPACT_MS) continue
        if (this.base.visible) drawShot(glow, s, T, share)
        if (age < 170) { if (this.base.visible) muzzle(glow, v.card, s.from, age / 170, 1.05 * v.size * S); const k = (1 - age / 170) ** 2; near = s.from; bright = Math.max(bright, k); sum.add(new Color(base).multiplyScalar(1.6 * k * v.lit)) }
      }
    }
    this.lit = bright
    if (own && !near && this.base.visible) { near = this.world(T, new Vector3().copy(this.held[0].p)); sum.set(colors[own]).multiplyScalar(0.16) }
    this.flash.pvFlash.value.copy(sum)
    if (near) this.flash.pvFlashPos.value.copy(near).applyMatrix4(camera.matrixWorldInverse)
    if (!this.base.visible) return
    if (own === 'exec') this.trail(T, glow)
    const p = this.plays.filter((k) => k.at <= T).pop()
    if (own === 'defense' && p?.clip === 'guard') {
      const k = smooth(p.at + 60, p.at + 240, T), c = this.world(T, new Vector3().copy(this.held[0].p)), q = new Quaternion().setFromAxisAngle(UP, this.yaw(T) + PI).multiply(this.held[0].q)
      const f = new Vector3(0, 0, 0.35 * this.base.scale).applyQuaternion(q), hit = this.struck.filter((t) => t <= T).pop()
      barrier(glow, c.add(f), q, 1.15 * SIZE[this.id].defense * this.base.scale, T, k, hit === undefined ? 9 : (T - hit) / 1000)
    }
  }
  // 刃の軌跡。SPAN ミリ秒ぶんを TICK ごとの決まった時刻で測り、間は曲線でおぎなう（ぼけの刻みで模様が出ないように、時刻の目盛りをそろえる）
  private readonly cuts = Array.from({ length: 2 }, () => ({ a: Array.from({ length: 24 }, () => new Vector3()), b: Array.from({ length: 24 }, () => new Vector3()), k: new Float32Array(24), age: new Float32Array(24) }))
  private trail(T: number, glow: Glow) {
    const TICK = 7, SPAN = 135, N0 = 24
    // 前の動きとつながっていない所（fade なしの切りかえ）より前は、軌跡にしない
    let from = -Infinity; for (const p of this.plays) if (p.at <= T && p.fade <= 0) from = Math.max(from, p.at)
    for (const c of this.cards) if (c.at <= T && c.at > -1e8) from = Math.max(from, c.at)
    let n = 0, t = T, k = Math.floor((T - 0.5) / TICK), before = T
    for (; n < N0 && T - t < SPAN && t >= from; n++, before = t, t = k-- * TICK) {
      this.poseAt(t, this.probe); const h = this.sample2; holdAt(this.id, 'exec', this.skel, this.probe, t, h)
      const s = SIZE[this.id].exec
      for (const x of [0, 1]) {
        const c = this.cuts[x]
        c.a[n].set(0, 0.30 * s, 0).applyQuaternion(h[x].q).add(h[x].p); c.b[n].set(0, 0.84 * s, 0).applyQuaternion(h[x].q).add(h[x].p)
        // 体の座標で、刃先の速さ。速い所だけ光る
        if (n) { c.k[n] = smooth(7, 17, c.b[n].distanceTo(tips[x]) / Math.max(1e-3, (before - t) / 1000)); if (n === 1) c.k[0] = c.k[1] }
        tips[x].copy(c.b[n]); c.age[n] = clamp((T - t) / SPAN); this.world(t, c.a[n]); this.world(t, c.b[n])
      }
    }
    if (n > 2) for (const c of this.cuts) {
      let top = 0; for (let i = 0; i < n; i++) top = Math.max(top, c.k[i] * (1 - c.age[i]))
      if (top < 0.02) continue
      const FINE = 3, nu = (n - 1) * FINE + 1, NV = 5
      const curve = (list: Vector3[], i: number, out: Vector3) => {
        const x = i / FINE, j = Math.min(n - 2, Math.floor(x)), f = x - j, p0 = list[Math.max(0, j - 1)], p1 = list[j], p2 = list[j + 1], p3 = list[Math.min(n - 1, j + 2)]
        for (const e of ['x', 'y', 'z'] as const) out[e] = p1[e] + 0.5 * f * (p2[e] - p0[e] + f * (2 * p0[e] - 5 * p1[e] + 4 * p2[e] - p3[e] + f * (3 * (p1[e] - p2[e]) + p3[e] - p0[e])))
        return out
      }
      const of = (list: Float32Array, i: number) => { const x = i / FINE, j = Math.min(n - 2, Math.floor(x)); return lerp(list[j], list[j + 1], x - j) }
      const place = (i: number, j: number, out: Vector3) => { curve(c.b, i, tmp2); out.copy(curve(c.a, i, tmp).lerp(tmp2, j / (NV - 1))) }
      glow.skin(nu, NV, place, colors.exec, (i, j) => of(c.k, i) * (1 - of(c.age, i)) ** 1.4 * (j / (NV - 1)) ** 1.3)
      glow.skin(nu, NV, place, '#ffc85a', (i, j) => of(c.k, i) * (1 - of(c.age, i)) ** 2.4 * (j / (NV - 1)) ** 4)
    }
    this.poseAt(T, this.pose)
  }
  reset() {
    this.plays = []; this.looks = []; this.volleys = []; this.keys = []; this.table = null; this.faces = {}; this.talks = []; this.struck = []
    this.cards = [{ at: -1e9, card: this.body.card }]; this.base = { ...HOME[this.id] }; this.fresh = true
  }
}
/** 人の足うら（かかと・母指球・つま先・ひざ）と、握った形の手のまん中を、形から測る。VRM を差しかえても、めりこまず、持つ所もずれないように */
function fit(vrm: VRM, rest: Record<string, Vector3>): { soles: [string, V3][]; fist: [number, number, number] | null } {
  const of = (bone: string) => {
    const root = vrm.humanoid.getRawBoneNode(bone), out: Vector3[] = []
    vrm.scene.traverse((o) => {
      const m = o as SkinnedMesh; if (!m.isSkinnedMesh) return
      const under = m.skeleton.bones.map((b) => { let x: Object3D | null = b; while (x && x !== root) x = x.parent; return !!x })
      if (!under.includes(true)) return
      const ix = m.geometry.getAttribute('skinIndex'), w = m.geometry.getAttribute('skinWeight')
      for (let i = 0; i < ix.count; i++) { let k = 0; for (let j = 0; j < 4; j++) if (under[ix.getComponent(i, j)]) k += w.getComponent(i, j); if (k > 0.5) out.push(m.getVertexPosition(i, new Vector3()).applyMatrix4(m.matrixWorld)) }
    })
    return out
  }
  const foot = of('leftFoot'), low = Math.min(...foot.map((p) => p.y)), flat = foot.filter((p) => p.y < low + 0.02), z = flat.map((p) => p.z), x = flat.reduce((s, p) => s + p.x, 0) / flat.length, heel = Math.min(...z), knee = rest.leftLowerLeg
  const tip = foot.filter((p) => p.y < low + 0.05).reduce((a, p) => (p.z > a.z ? p : a)) // つま先は少し反っていることが多い
  const hand = rest.leftIndexProximal ? [] : of('leftHand'), mid = hand.reduce((s, p) => s.add(p), new Vector3()).divideScalar(hand.length || 1).sub(rest.leftHand)
  return {
    soles: [['leftFoot', [x, low, heel]], ['leftFoot', [x, low, rest.leftToes?.z ?? lerp(heel, tip.z, 0.7)]], [rest.leftToes ? 'leftToes' : 'leftFoot', [x, tip.y, tip.z]], ['leftLowerLeg', [knee.x, knee.y, knee.z + 0.075]]],
    fist: hand.length ? [mid.x, mid.y, mid.z] : null,
  }
}
/** 等間隔のキーを引く */
function at(ts: ArrayLike<number>, t: number) {
  const n = ts.length - 2; let i = clamp(Math.floor(t / (ts[1] - ts[0] || 1)), 0, n)
  while (i > 0 && ts[i] > t) i--
  while (i < n && ts[i + 1] <= t) i++
  return i
}
/** 巨獣に当てる所のずれ（m）。4 人の光が 1 点に重なって白くとばないように、体に散らす */
const SPREAD: Record<ActorId, [number, number]> = { human: [-0.8, 0.3], neo: [0.35, -0.7], cat: [-0.3, 1.0], bird: [0.9, 0.2] }
/** はじめに立つ所。広場で巨獣（奥、z が小さい側）を向いて並ぶ */
const HOME: Record<ActorId, Actor['base']> = {
  human: { x: -0.9, y: 0, z: 4.4, yaw: 0, scale: 1, visible: true }, neo: { x: 0.9, y: 0, z: 4.8, yaw: 0, scale: 1, visible: true },
  cat: { x: -2.5, y: 0, z: 5.0, yaw: 0, scale: 1, visible: true }, bird: { x: 2.5, y: 0, z: 5.2, yaw: 0, scale: 1, visible: true },
}

export class Troupe {
  readonly root = new Group()
  readonly soft = glowMap()
  readonly glow = new Glow()
  readonly actors = new Map<ActorId, Actor>()
  readonly eye = new Vector3()
  /** 何人が同時に撃っているかで決まる、着弾の明るさ */
  share = 1
  private readonly mark = new Vector3()
  ready = false
  error = ''
  /** 自分（撮影用の体）の手元の装備を隠す */
  hideOwn = true

  constructor() { this.root.name = 'pv-cast'; this.root.add(this.glow.root) }

  async load() {
    try {
      const index = (await (await fetch(HERE + 'anim/index.json')).json()) as Record<string, Record<string, string>>
      const files = new Map<string, Promise<Take>>()
      const get = (file: string) => { if (!files.has(file)) files.set(file, loadTake(HERE + 'anim/' + file)); return files.get(file)! }
      await Promise.all(IDS.map(async (id) => {
        const loader = new GLTFLoader(); loader.register((p) => new VRMLoaderPlugin(p))
        const vrm = (await loader.loadAsync(HERE + FILE[id])).userData.vrm as VRM
        VRMUtils.rotateVRM0(vrm)
        const takes: Record<string, Take> = {}
        await Promise.all(Object.entries(index).map(async ([name, v]) => { takes[name] = await get(v[BODY[id].takes.find((b) => v[b]) ?? 'standard'] ?? Object.values(v)[0]) }))
        const a = new Actor(id, vrm, takes, this); a.reset(); this.actors.set(id, a)
      }))
      this.ready = true
    } catch (e) { this.error = String((e as Error)?.stack ?? e); console.error('[pv] 読みこめない', e) }
  }
  /** 見る・狙う相手の場所 */
  point(to: Target): Vector3 | null {
    if (to === 'cam') return this.eye
    if (to === 'meet') { const m = this.meeting; return this.mark.set(...m.a).lerp(tmp2.set(...m.b), smooth(m.at, m.until, this.T)) }
    if (to === 'boss') {
      const g = targets.get('gate')
      if (g) return this.mark.copy(g.pos)
      const h = spots.get('horn'); if (h) return this.mark.copy(h)
      return beastMouth.lengthSq() > 1 ? this.mark.copy(beastMouth) : this.mark.set(0, 4.6, -3.6)
    }
    if (typeof to === 'string') { const a = this.actors.get(to); return a ? this.mark.copy(a.group.position).setY(a.group.position.y + a.skel.wp[IX.head].y * a.base.scale) : null }
    return this.mark.set(to[0], to[1], to[2])
  }
  /** 光の押し合いの、ぶつかる点（a から b へ動く）と、巨獣の光線 */
  meeting: { a: V3; b: V3; at: number; until: number } = { a: [0, 2, -3], b: [0, 2, -3], at: 0, until: 1 }
  breaths: { at: number; until: number; to: Target; size: number; card: Card }[] = []
  private T = 0
  update(T: number, camera: Camera) {
    if (!this.ready) return
    this.T = T
    camera.updateMatrixWorld(); aimLights(camera); camera.getWorldPosition(this.eye); this.glow.begin(camera)
    let n = 0; for (const a of this.actors.values()) n += a.busy(T)
    this.share = 1 / Math.sqrt(Math.max(1, n))
    for (const a of this.actors.values()) { a.update(T, this.root); a.effects(T, this.glow, camera) }
    for (const b of this.breaths) {
      const k = smooth(b.at, b.at + 240, T) * (1 - smooth(b.until, b.until + 200, T)), to = k > 0 ? this.point(b.to)?.clone() : null
      if (to) drawBeam(this.glow, b.card, beastMouth.clone(), to, T, k, b.size, 5.1, 0.7)
    }
    this.glow.end()
    if (this.hideOwn) for (const n of ['raid-relic-cast', 'raid-held', 'raid-held-chip', 'raid-held-body']) { const o = this.root.parent?.getObjectByName(n); if (o) o.visible = false }
  }
  skins() { let n = 0; this.root.traverse((o) => { if ((o as SkinnedMesh).isSkinnedMesh) n++ }); return n }

  /** window.__cast */
  readonly api = this.build()
  private build() {
    const now = () => performance.now(), who = (id: ActorId) => { const a = this.actors.get(id); if (!a) throw new Error(`__cast: ${id} はいない（human / neo / cat / bird）`); return a }
    const known = (id: ActorId, clip: string) => { const c = clip === 'attack' ? ATTACK[who(id).cardAt(now()).card ?? 'user'] : clip; if (!MOVES[c] && !TAKES[c]) throw new Error('__cast: その動きは無い: ' + clip); return c }
    const troupe: Troupe = this
    return {
      get ready() { return troupe.ready }, get error() { return troupe.error }, troupe,
      /** 置く。書いた値だけ変わる。x・y・z を書くと path は消える */
      set(id: ActorId, o: Partial<Actor['base']> & { card?: Card | null; at?: number }) {
        const a = who(id), { card, at: when, ...b } = o
        if (b.x !== undefined || b.y !== undefined || b.z !== undefined) { a.keys = []; a.setPath([], false) }
        Object.assign(a.base, b)
        if (card !== undefined) { a.cards.push({ at: when ?? now(), card }); a.cards.sort((x, y) => x.at - y.at) }
      },
      /** 通り道 [[ms,x,y,z,yaw],…]。yaw を省くと進む向き。open:true で、はしでも止まらずに通りぬける */
      path(id: ActorId, ks: PathKey[] | null, o: { open?: boolean } = {}) { who(id).setPath(ks ?? [], !!o.open) },
      /** 動きを始める。clip は clips() の名前か 'attack'（持っている装備の攻撃） */
      play(id: ActorId, clip: string, o: PlayOptions = {}) {
        const a = who(id), c = known(id, clip)
        a.plays.push({ clip: c, at: o.at ?? now(), speed: o.speed ?? 1, from: o.from ?? 0, loop: o.loop ?? !!MOVES[c]?.loop, fade: o.fade ?? 200, root: o.root ?? true, mirror: !!o.mirror, hold: !!o.hold })
        a.plays.sort((x, y) => x.at - y.at)
        return { at: a.plays[a.plays.length - 1].at, len: a.length(c) }
      },
      /** 動きながら移る（跳びのく・着地など）。動きの中の「動き出し〜着地」に合わせて通り道を作る */
      go(id: ActorId, clip: string, o: PlayOptions & { to: V3; yaw?: number }) {
        const a = who(id), T = o.at ?? now(), sp = o.speed ?? 1, span = MOVES[clip]?.span ?? [0, a.length(clip)], p = a.spot(T, new Vector3()), y = a.yaw(T)
        const t = (s: number) => T + (Math.max(0, s - (o.from ?? 0)) / sp) * 1000
        a.setPath([[T - 1, p.x, p.y, p.z, y], [t(span[0]), p.x, p.y, p.z, y], [t(span[1]), lerp(p.x, o.to[0], 0.86), o.to[1], lerp(p.z, o.to[2], 0.86), o.yaw ?? y], [t(span[1]) + 260 / sp, ...o.to, o.yaw ?? y]], false)
        return this.play(id, clip, { ...o, at: T })
      },
      /** 顔と目を向ける。[x,y,z]・'boss'・'cam'・ほかの人。null でやめる */
      look(id: ActorId, to: Target | null, o: { at?: number; fade?: number } = {}) { const a = who(id); a.looks.push({ at: o.at ?? now(), fade: o.fade ?? 260, to }); a.looks.sort((x, y) => x.at - y.at) },
      /** 装備から光を撃つ。beam:true で一続きの光線 */
      fire(id: ActorId, o: FireOptions = {}) {
        const a = who(id), t = o.at ?? now(), card = o.card ?? a.cardAt(t).card ?? 'user'
        a.volleys.push({ at: t, until: o.until ?? t + 1, to: o.to ?? 'boss', every: o.every ?? (card === 'user' ? 60000 / 144 / 2 : 60000 / 144), beam: !!o.beam, size: o.size ?? 1, lit: o.lit ?? 1, card, shots: new Map() })
      },
      /** 光の押し合い。ぶつかる点を a から b へ動かす。撃つ側は to:'meet' */
      meet(a: V3, b: V3, o: { at: number; until: number }) { troupe.meeting = { a, b, ...o } },
      /** 巨獣の口からの光線 */
      breath(o: { at: number; until: number; to?: Target; size?: number; card?: Card }) { troupe.breaths.push({ to: 'meet', size: 2.4, card: 'exec', ...o }) },
      /** 盾の構えのとき、受けた瞬間の光（ミリ秒の並び） */
      struck(id: ActorId, times: number[]) { who(id).struck = [...times].sort((x, y) => x - y) },
      /** 表情（angry・happy・aa など 0〜1） */
      face(id: ActorId, o: Record<string, number>) { who(id).faces = o },
      /** 口をぱくぱくさせる間 */
      talk(id: ActorId, o: { at?: number; until: number }) { who(id).talks.push([o.at ?? now(), o.until]) },
      /** アバターの明かり。arena・magma・frost・storm・danger・flash か、変えたい値 */
      light(l: string | Partial<Look>) { return setLook(l) },
      /** いる場所と、装備の光が出る所（カメラで追う時に使う） */
      where(id: ActorId, T = now()) {
        const a = who(id), p = a.spot(T, new Vector3()), tip = a.tip(T, new Vector3()), head = a.world(T, new Vector3().copy(a.skel.wp[IX.head]))
        return { at: p.toArray(), yaw: a.yaw(T), head: head.toArray(), tip: tip.toArray(), speed: a.speed(T) * a.base.scale }
      },
      clips(id: ActorId = 'human') {
        const a = who(id)
        return { ...Object.fromEntries(Object.entries(MOVES).map(([k, m]) => [k, { len: +m.len.toFixed(3), loop: !!m.loop, hits: m.hits?.map((h) => +h.toFixed(3)) ?? [], note: m.note, own: true }])),
          ...Object.fromEntries(Object.entries(TAKES).map(([k, m]) => [k, { len: +a.length(k).toFixed(3), loop: false, hits: m.hits ?? [], note: m.note, own: false }])) } as Record<string, { len: number; loop: boolean; hits: number[]; note: string; own: boolean }>
      },
      /** 台本を消して、はじめの並びに戻す */
      reset(id?: ActorId) { for (const k of id ? [id] : IDS) who(k).reset(); if (!id) { setLook('arena'); troupe.breaths = [] } },
    }
  }
}
export type CastApi = Troupe['api']

async function loadTake(url: string): Promise<Take> {
  const loader = new GLTFLoader(); loader.register((p) => new VRMAnimationLoaderPlugin(p))
  const g = await loader.loadAsync(url), a = (g.userData.vrmAnimations as VRMAnimation[])[0], rot: Track[] = []
  for (const [name, t] of a.humanoidTracks.rotation) if (IX[name] !== undefined) rot.push([IX[name], t.times, t.values])
  const h = a.humanoidTracks.translation.get('hips')!
  return { len: a.duration, rot, ht: h.times, hv: h.values, rest: a.restHipsPosition.y }
}
