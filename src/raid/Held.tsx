/**
 * 装備を手に持って見せる。見た目だけで、当たりは combat.tsx が決める。
 *   自分の目で見ているとき … 目の前に、手袋の手と装備（自分の画面だけ）
 *   離れたカメラ・ほかの人 … アバターの腕を曲げて手に持たせる（hold.ts）
 *   VR                     … コントローラーの握りの場所。アバターの手が近ければ、その手のひら
 * 押すたび、当たっても外れても振る。届くときは装備が明るく光り、右下の札に名前と「あと何 m か」を出す。
 */
import { useFrame, useThree } from '@react-three/fiber'
import { useUsers } from '@xrift/world-components'
import { useEffect, useMemo, useRef } from 'react'
import { Group, Mesh, MeshBasicMaterial, Quaternion, Vector3, type BufferGeometry, type PerspectiveCamera, type Scene } from 'three'
import { TOUCH, PRESS } from './attackInput'
import { AIR_REACH, airReach, airSpots, attackDistance, attackFacing, carrying, combatProbe } from './combat'
import { CARDS, CARD_IDS, type CardId } from './content'
import { useLab } from './debuffs'
import { raid } from './director'
import { BODY, BODY_SIZE, bowAt, EYE, EYE_SIZE, Gear, glove, GRASP, moveAt, near, nockAt, sleeve, TIP, turn, wristOf, type Key } from './gear'
import { live } from './engine'
import { hand, SWING, swingHand } from './hand'
import { heldProbe } from './heldProbe'
import { aroundRender, createHold, type Grip, type Side } from './hold'
import { LocalView } from './Overlays'
import { locked, me } from './player'
import { RELIC_NAMES } from './Relics'
import { keyOpen } from './rules'
import { hold as place, screenOf, start, whole } from './screen'
import { roster, useRosterVersion } from './sync'
import { makeCanvas, FONT } from './text'

const SIDES: Record<CardId, Side[]> = { exec: ['right', 'left'], remote: ['left'], defense: ['left'], repair: ['right'], user: ['right'], monitor: ['right'] }
/** 手のひらから浮かせる高さ（装備の大きさに対する割合） */
const LIFT = 0.62

/** いま攻撃が届くか。gap は届くまでの m */
function range() {
  const { b, myRoom: room } = raid
  if (b.status !== 'running' || !raid.member || !room || raid.now < b.actStartS) return null
  const reach = CARDS[me.card].reach
  if (room === 'sky') {
    if (!airSpots.length || !keyOpen(b, 'gate', raid.left, raid.now)) return null
    const r = airReach(eyeAt, lookAt)
    return { facing: r.facing, gap: Math.ceil(r.near - reach * AIR_REACH) }
  }
  const key = room === 'inner' ? 'core' : room === 'arena' ? 'gate' : null
  if (!key || !keyOpen(b, key, raid.left, raid.now)) return null
  const d = attackDistance(key)
  return Number.isFinite(d) ? { facing: attackFacing(key), gap: Math.ceil(d - reach) } : null
}
const eyeAt = new Vector3(), lookAt = new Vector3()
const silent = () => {}

/** 1 人ぶんの装備。parts は手ごと */
class Kit {
  readonly root = new Group()
  readonly gears: Gear[]
  constructor(readonly card: CardId, front = false) {
    this.gears = SIDES[card].map((_, i) => new Gear(card, i, front))
    for (const g of this.gears) this.root.add(g.root)
  }
  dispose() { this.root.removeFromParent(); for (const g of this.gears) g.dispose() }
}
/** 目の前の手。装備と手袋と袖 */
class Hands extends Kit {
  readonly gloves: { mesh: Mesh; sleeve: Mesh; left: boolean; grasp: 'fist' | 'palm' }[] = []
  private readonly mat = near(new MeshBasicMaterial({ vertexColors: true, toneMapped: false }))
  private readonly geos: BufferGeometry[] = []
  constructor(card: CardId) {
    super(card, true)
    const add = (left: boolean, grasp: 'fist' | 'palm') => {
      const make = (g: BufferGeometry) => { this.geos.push(g); const m = new Mesh(g, this.mat); m.raycast = silent; m.frustumCulled = false; this.root.add(m); return m }
      this.gloves.push({ mesh: make(glove(card, grasp, left)), sleeve: make(sleeve(card)), left, grasp })
    }
    add(false, GRASP[card])
    if (card === 'exec') add(true, 'fist')
    // 弓は、つるを引くもう片方の手も見せる
    if (card === 'remote') add(false, 'fist')
  }
  dispose() { super.dispose(); this.mat.dispose(); for (const g of this.geos) g.dispose() }
}

export function Held() {
  const { scene, get } = useThree()
  const users = useUsers()
  const eyes = useRef<Group>(null), bodies = useRef<Group>(null), chip = useRef<Mesh>(null)
  const hold = useMemo(() => createHold(scene), [scene])
  const cv = useMemo(() => makeCanvas(640, 200), [])
  const s = useMemo(() => ({
    hands: null as Hands | null, kit: null as Kit | null, key: [0, 0, 0, 0, 0, 0] as Key, q: new Quaternion(), aim: new Quaternion(), p: new Vector3(), w: new Vector3(), e: new Vector3(),
    head: new Vector3(), feet: new Vector3(), flat: new Vector3(), glow: 0, since: 0, drawn: '', drawnAt: 0, line: 'none', walk: 0, was: new Vector3(), grip: new Quaternion(),
  }), [])
  useEffect(() => () => { s.hands?.dispose(); s.kit?.dispose(); cv.tex.dispose() }, [s, cv])

  const swingT = (card: CardId) => Math.min(1, (performance.now() - hand.at) / 1000 / SWING[card])

  useFrame(({ camera, gl, size: view }, dt) => {
    const t = performance.now(), xr = gl.xr.isPresenting, cam = xr ? gl.xr.getCamera() : camera
    cam.getWorldPosition(eyeAt); cam.getWorldDirection(lookAt)
    const on = carrying(), r = on ? range() : null
    hand.ready = !!r && r.facing && r.gap <= 0 && !locked()
    // 自動の連撃のあいだも、振り続ける
    if (on && combatProbe.attacking && t - hand.at > Math.max(520, SWING[me.card] * 1000 + 60)) swingHand(me.card)
    s.glow += ((hand.ready ? 1 : 0) - s.glow) * (1 - Math.exp(-dt * 8))
    if (!on) s.since = t
    // ── 右下の札 ──
    const m = chip.current!
    // 戦績が出ているあいだは出さない（スマホの横持ちで重なる）
    m.visible = on && !xr && !((raid.b.status === 'won' || raid.b.status === 'lost') && live.zone !== 'lobby')
    heldProbe.card = me.card
    heldProbe.state = !on ? '' : locked() ? 'locked' : !r ? 'idle' : combatProbe.attacking ? 'hitting' : !r.facing ? 'turn' : r.gap > 0 ? 'far' : 'ready'
    if (!m.visible) { heldProbe.text = ''; return }
    const st = heldProbe.state, name = RELIC_NAMES[me.card], lobby = raid.b.status !== 'running'
    const text = st === 'locked' ? `攻撃停止中　${Math.ceil((me.lockUntil - t) / 1000)}秒` : st === 'hitting' ? '攻撃中' : st === 'turn' ? '敵の方を向く' : st === 'far' ? `あと ${r!.gap}m 近づく` : st === 'ready' ? `届く！　${PRESS}` : lobby ? `${PRESS}で試し振り` : ''
    heldProbe.text = name + '／' + text
    const phone = TOUCH ? screenOf(view) : null
    const key = [name, text, phone?.W, phone?.H].join('|')
    const color = CARDS[me.card].color, good = st === 'ready' || st === 'hitting', tone = good ? '#8dffc0' : st === 'locked' ? '#ff9a86' : '#ffe08a'
    if (phone) {
      // スマホは案内が距離を言うので、名前だけ
      const w = Math.min(104 * phone.k, phone.relic.r * 2 + 8), h = 20 * phone.k
      if (key !== s.drawn) {
        s.drawn = key
        const g = start(cv, w / phone.k, 20)
        g.fillStyle = 'rgba(3,14,31,.86)'; g.beginPath(); g.roundRect(0, 0, w / phone.k, 20, 7); g.fill()
        g.fillStyle = '#fff'; g.font = `bold 12px ${FONT}`; g.textAlign = 'center'; g.fillText(name, w / phone.k / 2, 10.5, w / phone.k - 8)
      }
      const x = Math.min(phone.W - w - 2, phone.relic.x - w / 2)
      place(m, { x, y: phone.relic.y + phone.relic.r - h - 1, w, h }, phone, camera, 0.6)
      return
    }
    const e = camera.projectionMatrix.elements, hx = 0.6 / Math.abs(e[0]), hy = 0.6 / Math.abs(e[5]), k = Math.min(1, 0.54 / Math.abs(e[0]) / 0.25, 0.58 / Math.abs(e[5]) / 0.2)
    const rows = text ? 2 : 1, H = rows === 2 ? 132 : 72, w = 0.205 * k, h = (w * H) / 420
    if (key !== s.drawn) {
      s.drawn = key
      whole(cv, H)
      const g = cv.g
      g.clearRect(0, 0, 640, 200)
      cv.tex.repeat.x = 420 / 640
      g.fillStyle = 'rgba(3,14,31,.86)'; g.beginPath(); g.roundRect(0, 0, 420, H, 20); g.fill()
      g.fillStyle = color; g.beginPath(); g.roundRect(0, 0, 14, H, [20, 0, 0, 20]); g.fill()
      g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = '#fff'; g.font = `900 38px ${FONT}`
      g.fillText(name, 32, 38, 372)
      if (text) { g.fillStyle = tone; g.font = `bold 36px ${FONT}`; g.fillText(text, 32, 94, 372) }
      cv.tex.needsUpdate = true
    }
    camera.getWorldQuaternion(m.quaternion)
    m.scale.set(w, h, 1)
    m.position.set(hx * 0.965 - w / 2, -hy * 0.945 + h / 2, -0.6).applyQuaternion(m.quaternion).add(eyeAt)
  })

  /** 描画の直前。カメラとアバターが決まったあとなので、手から遅れない */
  const before = () => {
    const front = eyes.current, body = bodies.current
    if (!front || !body) return
    front.visible = body.visible = false
    heldProbe.view = ''
    if (!carrying()) return
    const { camera, gl, size: view } = get(), card = me.card, xr = gl.xr.isPresenting, move = users.getLocalMovement(), t = swingT(card), dim = locked() ? 0.4 : 1
    const beat = performance.now() / 1000, shine = (0.22 + 0.34 * s.glow + (t < 1 ? 0.5 * Math.sin(Math.PI * t) : 0)) * dim
    s.feet.set(move.position.x, move.position.y, move.position.z)
    s.head.copy(s.feet); s.head.y += users.getLocalAvatarHeight?.()?.eyeHeight ?? 1.35
    camera.getWorldPosition(s.e)
    // ── 自分の目で見ているとき ──
    if (!xr && s.e.distanceTo(s.head) < 0.6) {
      if (s.hands?.card !== card) { s.hands?.dispose(); s.hands = new Hands(card); front.add(s.hands.root) }
      const h = s.hands, pr = (camera as PerspectiveCamera).projectionMatrix.elements, hx = 1 / Math.abs(pr[0]), hy = 1 / Math.abs(pr[5])
      const phone = TOUCH ? screenOf(view) : null
      front.visible = true
      front.position.copy(s.e); camera.getWorldQuaternion(front.quaternion)
      // 持ち上げてくる・歩く揺れ
      const up = Math.min(1, (performance.now() - s.since) / 260), rise = (1 - up) * (1 - up)
      const speed = Math.min(1, (move.horizontalSpeed ?? 0) / 4); s.walk += speed * 0.13
      const bx = Math.sin(s.walk) * 0.008 * speed, by = Math.abs(Math.cos(s.walk)) * 0.012 * speed + Math.sin(beat * 1.7) * 0.003
      s.aim.identity()
      const odd = hand.serial % 2 === 1, bow = card === 'remote' ? bowAt(t) : null
      h.gears.forEach((g, i) => {
        const left = i === 1, mine = card !== 'exec' || (t < 1 && left === odd)
        moveAt(EYE[card], mine ? t : 1, s.key)
        const k = s.key, size = EYE_SIZE[card], gl2 = h.gloves[i]
        turn(s.aim, k, left, g.root.quaternion)
        if (phone) {
          // スマホは右下の決まった四角に収める。両手持ちも片手だけ見せる
          const px = (2 * hy * k[2]) / phone.H, z = 1, f = (phone.relic.r * 2 * px) / ({ exec: 0.27, repair: 0.29, remote: 0.33, defense: 0.31, user: 0.22, monitor: 0.24 } as const)[card]
          h.root.scale.setScalar(1)
          g.root.visible = gl2.mesh.visible = gl2.sleeve.visible = !left
          const rest = EYE[card].rest
          g.root.position.set((phone.relic.x - phone.W / 2) * px + (k[0] - rest[0]) * hx * k[2] * 0.4, (phone.H / 2 - phone.relic.y - phone.relic.r * (GRASP[card] === 'palm' ? 0.05 : card === 'exec' || card === 'repair' ? 0.5 : 0.1)) * px + (k[1] - rest[1]) * hy * k[2] * 0.4 - rise * 0.2, -k[2])
          g.root.scale.setScalar(size * f * z)
          gl2.mesh.scale.setScalar(f * z)
        } else {
          const wide = Math.min(1, hx / hy / 1.2)
          g.root.position.set((left ? -1 : 1) * k[0] * hx * k[2] + bx, k[1] * hy * k[2] + by - rise * 0.35, -k[2])
          g.root.scale.setScalar(size * (0.6 + 0.4 * wide))
          gl2.mesh.scale.setScalar(0.6 + 0.4 * wide)
        }
        g.shine(shine, dim)
        if (bow) g.draw(bow.pull, bow.nocked)
        if (card === 'user') g.root.quaternion.multiply(s.q.setFromAxisAngle(s.w.set(0.2, 1, 0.1).normalize(), beat * 0.9 + (t < 1 ? t * Math.PI * 2 : 0)))
        wear(gl2, g.root.position, i, k, left)
      })
      if (bow) {
        const g = h.gears[0].root, w = h.gloves[1]
        s.p.set(0, 0, -nockAt(bow.pull) - 0.03).multiplyScalar(g.scale.x).applyQuaternion(g.quaternion).add(g.position)
        w.mesh.visible = w.sleeve.visible = !phone
        w.mesh.scale.copy(h.gloves[0].mesh.scale)
        moveAt(EYE[card], 1, s.key); s.key[5] = 1.1; s.key[4] = -0.2
        wear(w, s.p, 1, s.key, false)
      }
      front.updateMatrixWorld(true)
      heldProbe.view = 'eye'
      heldProbe.tip.set(...TIP[card]).applyMatrix4(h.gears[card === 'exec' && odd ? 1 : 0].root.matrixWorld)
      return
    }
    // ── 体に持たせる ──
    if (s.kit?.card !== card) { s.kit?.dispose(); s.kit = new Kit(card); body.add(s.kit.root) }
    body.visible = true
    const ok = xr ? inVr(s.kit, card, t) : carry(s.kit, hold, { id: users.localUser?.id ?? '', local: true, feet: s.feet, yaw: move.rotation.yaw, eye: s.head, vr: false }, t, hand.serial, 1 / 40)
    for (const g of s.kit.gears) { g.shine(shine, dim); if (card === 'remote') { const w = bowAt(t); g.draw(w.pull, w.nocked) } }
    body.updateMatrixWorld(true)
    heldProbe.view = xr ? 'vr' : 'body'
    heldProbe.rigs = ok ? 1 : 0
    heldProbe.tip.set(...TIP[card]).applyMatrix4(s.kit.gears[0].root.matrixWorld)
  }
  /** 手袋を装備の握りへ合わせ、袖を画面の外へ伸ばす（カメラの座標） */
  const wear = (g: Hands['gloves'][number], at: Vector3, i: number, k: Key, left: boolean) => {
    const card = me.card, size = g.mesh.scale.x
    turn(s.aim, k, left, g.mesh.quaternion)
    if (g.grasp === 'palm') { turn(s.aim, [0, 0, 0, k[3] * 0.4 + 0.15, 0.25, 0], left, g.mesh.quaternion); g.mesh.position.copy(at); g.mesh.position.y -= EYE_SIZE[card] * LIFT * size + 0.012 }
    else g.mesh.position.copy(at)
    const w = s.w.copy(wristOf(g.grasp, left)).multiplyScalar(size).applyQuaternion(g.mesh.quaternion).add(g.mesh.position)
    g.sleeve.position.copy(w)
    // ひじは、画面の下の外
    const elbow = s.feet.set((left ? -1 : 1) * (0.34 + (card === 'remote' && i === 1 ? 0.14 : 0)), -0.62 - (TOUCH ? 0.2 : 0), -0.12)
    const len = elbow.distanceTo(w)
    g.sleeve.quaternion.setFromUnitVectors(s.flat.set(0, 1, 0), elbow.sub(w).normalize())
    g.sleeve.scale.set(size, len, size)
  }
  /** VR：コントローラーの握り。手のひらを読めるアバターで近ければ、その手に合わせる */
  const inVr = (kit: Kit, card: CardId, t: number) => {
    const { gl, camera } = get(), frame = gl.xr.getFrame?.(), space = gl.xr.getReferenceSpace(), session = gl.xr.getSession(), id = users.localUser?.id ?? ''
    let any = false
    kit.gears.forEach((g, i) => {
      const side = SIDES[card].length === 2 ? SIDES[card][i] : 'right'
      g.root.visible = false
      const src = session && [...session.inputSources].find((q) => q.handedness === side), pose = src && frame && space ? frame.getPose(src.gripSpace ?? src.targetRaySpace, space) : null
      const own = hold.read(id, true, s.feet, side, GRASP[card])
      if (pose) {
        const { position: p, orientation: o } = pose.transform
        s.p.set(p.x, p.y, p.z); s.q.set(o.x, o.y, o.z, o.w)
        if (camera.parent) { s.p.applyMatrix4(camera.parent.matrixWorld); s.q.premultiply(camera.parent.getWorldQuaternion(s.grip)) }
        // 握りの空間は −Z が親指の側、−Y が前。装備は +Y が先、+Z が前
        s.q.multiply(s.grip.set(-Math.SQRT1_2, 0, 0, Math.SQRT1_2)).multiply(s.grip.setFromAxisAngle(s.w.set(0, 1, 0), Math.PI))
        if (own && own.at.distanceTo(s.p) < 0.6) s.p.copy(own.at)
      } else if (own) { s.p.copy(own.at); s.q.copy(own.q) }
      else return
      // 自分の顔に近いので、ほかの人に見える大きさより小さく持つ
      const size = BODY_SIZE[card] * (own?.size ?? 0.85) * (GRASP[card] === 'palm' ? 0.5 : 0.7), push = t < 1 ? Math.sin(Math.PI * t) : 0
      g.root.visible = any = true
      if (GRASP[card] === 'palm') {
        s.p.y += size * LIFT + 0.03
        s.p.addScaledVector(s.w.set(lookAt.x, 0, lookAt.z).normalize(), push * 0.25)
        s.q.setFromAxisAngle(s.w.set(0, 1, 0), Math.atan2(-lookAt.x, -lookAt.z))
      }
      g.root.position.copy(s.p); g.root.quaternion.copy(s.q); g.root.scale.setScalar(size * (1 + 0.08 * push))
    })
    return any
  }
  const now = useRef(before)
  now.current = before
  useEffect(() => aroundRender(scene, () => now.current(), hold.restore), [scene, hold])
  useRosterVersion()
  return (
    <>
      <LocalView>
        <group ref={eyes} name="raid-held" visible={false} />
        <mesh ref={chip} name="raid-held-chip" raycast={silent} renderOrder={9990} frustumCulled={false} visible={false}>
          <planeGeometry />
          <meshBasicMaterial map={cv.tex} transparent depthTest={false} depthWrite={false} toneMapped={false} />
        </mesh>
      </LocalView>
      <group ref={bodies} name="raid-held-body" visible={false} />
      {users.remoteUsers.map((u) => <Mate key={u.id} id={u.id} scene={scene} />)}
      <Pick />
    </>
  )
}
/** 参加をやめたら、選んだ印も消す */
function Pick() {
  const consent = useLab((s) => s.consent)
  useEffect(() => { if (!consent) hand.picked = false }, [consent])
  return null
}

const FAR = 45
const tmp = { q: new Quaternion(), aim: new Quaternion(), p: new Vector3(), y: new Vector3(0, 1, 0) }
interface Who { id: string; local: boolean; feet: Vector3; yaw: number; eye: Vector3; vr: boolean }
/** アバターの手に持たせる。骨が読めなければ体のそばに浮かせる */
function carry(kit: Kit, hold: ReturnType<typeof createHold>, who: Who, t: number, serial: number, every: number) {
  const { card } = kit, grasp = GRASP[card], odd = serial % 2 === 1
  tmp.aim.setFromAxisAngle(tmp.y, hold.facing(who.id, who.local, who.feet) ?? who.yaw)
  const grips: Grip[] = SIDES[card].map((side, i) => ({ side, grasp, key: moveAt(BODY[card], card !== 'exec' || (i === 1) === odd ? t : 1, [0, 0, 0, 0, 0, 0]) }))
  const got = who.vr ? grips.map((g) => hold.read(who.id, who.local, who.feet, g.side, grasp)) : hold.pose({ userId: who.id, isLocal: who.local, feet: who.feet, aim: tmp.aim, grips, every: t < 1 ? every / 2 : every })
  kit.gears.forEach((g, i) => {
    const h = got?.[i], side = grips[i].side === 'left' ? -1 : 1
    if (h) {
      const size = BODY_SIZE[card] * h.size
      g.root.scale.setScalar(size)
      g.root.position.copy(h.at)
      if (grasp === 'palm') { g.root.position.y += size * LIFT; g.root.quaternion.copy(tmp.aim).multiply(tmp.q.setFromAxisAngle(tmp.y, Math.PI)) }
      else g.root.quaternion.copy(h.q)
      if (card === 'defense') g.root.position.add(tmp.p.set(0, 0, 0.06 * size).applyQuaternion(g.root.quaternion))
    } else {
      const k = grips[i].key
      turn(tmp.aim, k, side < 0, g.root.quaternion)
      g.root.scale.setScalar(BODY_SIZE[card] * 0.8)
      g.root.position.set(side * (0.32 + k[0] * 0.4), k[1] * 0.5 - 0.1, -0.1 - k[2] * 0.5).applyQuaternion(tmp.aim).add(who.eye)
    }
  })
  return !!got?.[0]
}

/** ほかの人の装備 */
function Mate({ id, scene }: { id: string; scene: Scene }) {
  const root = useRef<Group>(null)
  const users = useUsers()
  const get = useThree((q) => q.get)
  const hold = useMemo(() => createHold(scene), [scene])
  const s = useMemo(() => ({ kit: null as Kit | null, dmg: 0, at: -1e9, n: 0, feet: new Vector3(), eye: new Vector3(), cam: new Vector3() }), [])
  useEffect(() => () => s.kit?.dispose(), [s])
  const before = () => {
    const g = root.current
    if (!g) return
    g.visible = false
    const r = roster.get(id), m = users.getMovement(id), { b } = raid
    if (!r?.consent || !m) return
    const fighting = b.status === 'running'
    if (fighting ? !b.members.includes(id) || raid.downIds.has(id) || b.clash : !r.entry) return
    const card = (CARD_IDS as readonly string[]).includes(r.card ?? '') ? (r.card as CardId) : 'user'
    s.feet.set(m.position.x, m.position.y, m.position.z)
    get().camera.getWorldPosition(s.cam)
    const d = s.cam.distanceTo(s.feet)
    if (d > FAR) return
    // 攻撃はその人のダメージが増えたことで分かる（0.5 秒ごと）
    const t0 = performance.now()
    if (r.dmg !== s.dmg) { if (r.dmg > s.dmg && t0 - s.at > SWING[card] * 1000) { s.at = t0; s.n++ } s.dmg = r.dmg }
    const t = Math.min(1, (t0 - s.at) / 1000 / SWING[card])
    if (s.kit?.card !== card) { s.kit?.dispose(); s.kit = new Kit(card); g.add(s.kit.root) }
    s.eye.copy(s.feet); s.eye.y += users.getAvatarHeight?.(id)?.eyeHeight ?? 1.35
    g.visible = true
    carry(s.kit, hold, { id, local: false, feet: s.feet, yaw: m.rotation.yaw, eye: s.eye, vr: !!m.isInVR }, t, s.n, d > 14 ? 1 / 10 : 1 / 20)
    for (const q of s.kit.gears) { q.shine(0.3 + (t < 1 ? 0.5 * Math.sin(Math.PI * t) : 0)); if (card === 'remote') { const w = bowAt(t); q.draw(w.pull, w.nocked) } }
    g.updateMatrixWorld(true)
  }
  const now = useRef(before)
  now.current = before
  useEffect(() => aroundRender(scene, () => now.current(), hold.restore), [scene, hold])
  return <group ref={root} name={`raid-held-${id}`} visible={false} />
}
