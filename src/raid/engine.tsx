/**
 * デバフを動かす本体と計測。
 *
 * 移動の乗っ取り（フリーズ・鈍足・押しっぱなし・反転・入力遅延）は2つの方式で比べる。
 *   方式A（瞬間移動）: 公式の useTeleport で毎フレーム自分を置き直す。公式どおりの手段。
 *     teleport は上下の速さも0にするので、空中では乗っ取らない（落ちる・跳ぶは本体のまま）。
 *   方式B（体の速さ）: 物理の世界から自分の体（動く剛体）を探し、物理の1刻みごとに横の速さだけ書き換える。
 *     公式の機能ではない（トランポリンと同じ探し方）。重力とジャンプはそのまま残る。
 * 入力は本体が教える「歩こうとしている向きと速さ」（getLocalMovement の direction × horizontalSpeed）。
 * 本番では WASD がワールドに届かないので、キーは読まない。
 */
import { useFrame } from '@react-three/fiber'
import { useBeforePhysicsStep } from '@react-three/rapier'
import { useServerClock, useTeleport, useUsers, type PlayerMovement } from '@xrift/world-components'
import { useEffect, useRef } from 'react'
import { Vector3 } from 'three'
import { DEFS, DELAY_MS, HEAVY_RATE, lab, ROLLBACK_BACK, ROLLBACK_EVERY, SLOW_RATE, type Kind, type Summary } from './debuffs'
import { ARENA_ENTRY, isRoomZone, JAIL_CENTER, LOBBY_RETURN, ROOM_BOUNDS, ROOM_ENTRY, roomOfZone, zoneOf, type Room } from './layout'

type StepWorld = Parameters<Parameters<typeof useBeforePhysicsStep>[0]>[0]
type Body = { isDynamic(): boolean; translation(): { x: number; y: number; z: number }; linvel(): { x: number; y: number; z: number }; setLinvel(v: { x: number; y: number; z: number }, wake: boolean): void }

/** モニターと検査が読む、いまの数字（毎フレーム書き換える） */
/** 試合中の参加者は、ロビーへ出ても接続切れが直らない（director が書く） */
export const downRule = { keep: false }
export const live = {
  zone: 'lobby' as ReturnType<typeof zoneOf>,
  room: null as Room | null,
  intent: 0,
  actual: 0,
  ratio: null as number | null,
  dir: null as number | null,
  jitterCm: 0,
  camJitterCm: 0,
  fps: 0,
  tpPerSec: 0,
  bodyFound: null as boolean | null,
  bodyVel: [0, 0, 0] as [number, number, number],
  grounded: true,
  vy: 0,
  latencyFrames: null as number | null,
  latencyMs: null as number | null,
  /** 方式Aで、置き直した位置から本体がずらした距離（cm） */
  driftCm: 0,
  out: null as { x: number; z: number } | null,
}

/** 助け（sync.tsx が書く。サーバー時計の ms） */
export const incoming = { help: 0, appeal: 0 }

interface Ctx {
  move: () => PlayerMovement
  serverNow: () => number
  teleport: (d: { position: [number, number, number]; yaw?: number }) => void
}
let ctx: Ctx | null = null

/** 計測のための記録（デバフ1回ぶん） */
const run = { sumRatio: 0, nRatio: 0, sumDir: 0, nDir: 0, jitSq: 0, nJit: 0, teleports: 0, bodyFound: null as boolean | null, sumSpeed: 0, nSpeed: 0 }
const resetRun = () => Object.assign(run, { sumRatio: 0, nRatio: 0, sumDir: 0, nDir: 0, jitSq: 0, nJit: 0, teleports: 0, bodyFound: null, sumSpeed: 0, nSpeed: 0 })

/** 単発の瞬間移動の反映を測る */
let pendingTp: { x: number; y: number; z: number; frame: number; t: number } | null = null
let frameNo = 0
function teleportOnce(p: [number, number, number], yaw?: number) {
  if (!ctx) return
  ctx.teleport(yaw === undefined ? { position: p } : { position: p, yaw })
  pendingTp = { x: p[0], y: p[1], z: p[2], frame: frameNo, t: performance.now() }
  run.teleports++
}

/** デバフをかける（パッド・ボスの攻撃から呼ぶ）。いまのデバフは上書きで終わらせる */
/** デバフが終わったときに呼ぶ（接続切れの自動再接続を数える、など） */
export const endListeners = new Set<(s: Summary) => void>()

export function applyDebuff(kind: Kind, ms?: number) {
  if (!ctx || !lab.get().consent) return
  // 接続切れの最中は、ほかのデバフを受けない（上書きで起き上がってしまわないように）
  if (lab.get().active?.kind === 'down' && kind !== 'down') return
  if (lab.get().active) endDebuff('上書き')
  const m = ctx.move()
  resetRun()
  work.anchor = null
  work.stuck = null
  work.queue.length = 0
  work.opposite = 0
  work.returnTo = ROOM_ENTRY[roomOfZone(zoneOf(m.position.x, m.position.y, m.position.z)) ?? 'arena']
  work.noBody = 0
  lab.apply(kind, [m.position.x, m.position.y, m.position.z], m.rotation.yaw, ctx.serverNow(), ms)
  if (kind === 'ban') teleportOnce(JAIL_CENTER)
  if (kind === 'sticky') {
    const l = work.lastIntent
    work.stuck = l ? { ...l } : { x: -Math.sin(m.rotation.yaw) * 4, z: -Math.cos(m.rotation.yaw) * 4 }
  }
}

/** いまのデバフを終わらせる */
export function endDebuff(why: string) {
  const a = lab.get().active
  if (!a) return
  const summary: Summary = {
    kind: a.kind,
    method: a.method,
    why,
    ratio: run.nRatio > 10 ? round(run.sumRatio / run.nRatio, 2) : null,
    jitterCm: run.nJit ? round(Math.sqrt(run.jitSq / run.nJit), 2) : 0,
    bodyFound: run.bodyFound,
    teleports: run.teleports,
    ms: Math.round(performance.now() - a.start),
  }
  const extra = { dir: run.nDir > 10 ? round(run.sumDir / run.nDir, 2) : null, speed: run.nSpeed ? round(run.sumSpeed / run.nSpeed, 2) : null }
  lab.clear(Object.assign(summary, extra))
  endListeners.forEach((l) => l(summary))
  if (a.kind === 'ban') teleportOnce(lab.get().consent ? work.returnTo : LOBBY_RETURN)
  work.anchor = null
  live.out = null
}

const round = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d

/** 乗っ取りの作業用 */
const work = {
  /** 方式Bで体が見つからなかった刻みの数 */
  noBody: 0,
  returnTo: ARENA_ENTRY as [number, number, number],
  room: 'arena' as Room,
  anchor: null as { x: number; z: number } | null,
  lastIntent: null as { x: number; z: number } | null,
  stuck: null as { x: number; z: number } | null,
  opposite: 0,
  queue: [] as { t: number; x: number; z: number }[],
  out: null as { x: number; z: number } | null,
  body: null as Body | null,
  bodyWait: 0,
  feet: { x: 0, y: 0, z: 0 },
  hist: [] as { t: number; x: number; y: number; z: number }[],
  lastHistAt: 0,
  lastRollbackAt: 0,
  pos: [] as Vector3[],
  cam: [] as Vector3[],
  speedWin: [] as { t: number; x: number; z: number }[],
  fpsWin: [] as number[],
  tpWin: [] as number[],
  guardAt: 0,
}

/** 乗っ取ったあとの横の速さ（m/s）。null＝乗っ取らない */
function outputFor(kind: Kind, ix: number, iz: number, now: number, dt: number): { x: number; z: number } | null {
  switch (kind) {
    case 'freeze':
    case 'down':
    case 'tpose':
      return { x: 0, z: 0 }
    case 'heavy':
      return { x: ix * HEAVY_RATE, z: iz * HEAVY_RATE }
    case 'slow':
      return { x: ix * SLOW_RATE, z: iz * SLOW_RATE }
    case 'reverse':
      return { x: -ix, z: -iz }
    case 'sticky': {
      const s = work.stuck ?? { x: 0, z: 0 }
      // 逆へ 0.3 秒入れ続けると止まる
      const il = Math.hypot(ix, iz), sl = Math.hypot(s.x, s.z)
      if (il > 0.5 && sl > 0.1 && (ix * s.x + iz * s.z) / (il * sl) < -0.5) work.opposite += dt
      else work.opposite = 0
      if (work.opposite > 0.3) {
        endDebuff('逆へ歩いて止めた')
        return null
      }
      return s
    }
    case 'delay': {
      work.queue.push({ t: now, x: ix, z: iz })
      while (work.queue.length > 2 && work.queue[1].t <= now - DELAY_MS) work.queue.shift()
      const q = work.queue[0]
      return q && q.t <= now - DELAY_MS ? { x: q.x, z: q.z } : { x: 0, z: 0 }
    }
    default:
      return null
  }
}

function findBody(world: StepWorld): Body | null {
  const f = work.feet
  let best: Body | null = null
  let bestD = 0.09
  world.bodies.forEach((b) => {
    const body = b as unknown as Body
    if (!body.isDynamic()) return
    const p = body.translation()
    const d = (p.x - f.x) ** 2 + (p.z - f.z) ** 2
    const dy = p.y - f.y
    if (d < bestD && dy > 0.2 && dy < 1.6) {
      best = body
      bestD = d
    }
  })
  return best
}

export function DebuffEngine() {
  const users = useUsers()
  const { teleport } = useTeleport()
  const clock = useServerClock()
  const usersRef = useRef(users)
  usersRef.current = users
  const clockRef = useRef(clock)
  clockRef.current = clock

  useEffect(() => {
    ctx = {
      move: () => usersRef.current.getLocalMovement(),
      serverNow: () => clockRef.current.now(),
      teleport,
    }
    return () => {
      ctx = null
    }
  }, [teleport])

  // 方式B: 物理の1刻みごとに、横の速さだけ書き換える
  useBeforePhysicsStep((world) => {
    const a = lab.get().active
    const out = work.out
    if (!a || a.method !== 'B' || !out) return
    try {
      let b = work.body
      if (b) {
        const p = b.translation()
        if (Math.hypot(p.x - work.feet.x, p.z - work.feet.z) > 1.5 || Math.abs(p.y - work.feet.y) > 3) b = work.body = null
      }
      if (!b && --work.bodyWait <= 0) {
        work.bodyWait = 15
        b = work.body = findBody(world)
      }
      run.bodyFound = !!b || run.bodyFound === true
      live.bodyFound = !!b
      if (!b) {
        // 本番の体が見つからないときは、公式の瞬間移動（方式A）に切り替える
        if (++work.noBody > 30) {
          a.method = 'A'
          lab.setMethod('A')
          console.info('[raid] 体が見つからないので方式Aに切り替え')
        }
        return
      }
      work.noBody = 0
      const v = b.linvel()
      b.setLinvel({ x: out.x, y: v.y, z: out.z }, true)
      live.bodyVel = [v.x, v.y, v.z]
    } catch {
      work.body = null
    }
  })

  const tmp = useRef(new Vector3())
  useFrame((state, delta) => {
    if (!ctx) return
    frameNo++
    const now = performance.now()
    const dt = Math.min(Math.max(delta, 1e-4), 0.1)
    const m = ctx.move()
    const H = m.position
    work.feet = { x: H.x, y: H.y, z: H.z }
    const s = lab.get()
    const a = s.active
    live.zone = zoneOf(H.x, H.y, H.z)
    live.room = roomOfZone(live.zone)
    if (live.room) work.room = live.room
    live.grounded = m.isGrounded
    live.vy = m.verticalSpeed

    // --- 計測: 入力の速さと実際の速さ ---
    const ix = m.direction.x * m.horizontalSpeed
    const iz = m.direction.z * m.horizontalSpeed
    live.intent = m.horizontalSpeed
    if (m.horizontalSpeed > 0.5) work.lastIntent = { x: ix, z: iz }
    work.speedWin.push({ t: now, x: H.x, z: H.z })
    while (work.speedWin.length > 2 && work.speedWin[0].t < now - 250) work.speedWin.shift()
    const w0 = work.speedWin[0]
    const span = (now - w0.t) / 1000
    const vx = span > 0.05 ? (H.x - w0.x) / span : 0
    const vz = span > 0.05 ? (H.z - w0.z) / span : 0
    live.actual = Math.hypot(vx, vz)
    live.ratio = m.horizontalSpeed > 0.5 ? live.actual / m.horizontalSpeed : null
    live.dir = m.horizontalSpeed > 0.5 && live.actual > 0.5 ? (vx * ix + vz * iz) / (live.actual * m.horizontalSpeed) : null

    // ゆれ: 3コマの真ん中が両隣の中点からどれだけ外れたか（足元とカメラ）
    const jitter = (list: Vector3[], p: Vector3) => {
      list.push(p.clone())
      if (list.length > 3) list.shift()
      if (list.length < 3) return 0
      return tmp.current.copy(list[0]).add(list[2]).multiplyScalar(0.5).distanceTo(list[1]) * 100
    }
    const jf = jitter(work.pos, new Vector3(H.x, 0, H.z))
    const jc = jitter(work.cam, state.camera.getWorldPosition(new Vector3()).setY(0))
    live.jitterCm = live.jitterCm * 0.9 + jf * 0.1
    live.camJitterCm = live.camJitterCm * 0.9 + jc * 0.1
    work.fpsWin.push(now)
    while (work.fpsWin[0] < now - 1000) work.fpsWin.shift()
    live.fps = work.fpsWin.length
    while (work.tpWin.length && work.tpWin[0] < now - 1000) work.tpWin.shift()
    live.tpPerSec = work.tpWin.length

    // 単発の瞬間移動が反映されるまで
    if (pendingTp) {
      if (Math.hypot(H.x - pendingTp.x, H.z - pendingTp.z) < 0.2 && Math.abs(H.y - pendingTp.y) < 1) {
        live.latencyFrames = frameNo - pendingTp.frame
        live.latencyMs = Math.round(now - pendingTp.t)
        pendingTp = null
      } else if (now - pendingTp.t > 3000) {
        live.latencyFrames = -1
        live.latencyMs = null
        pendingTp = null
      }
    }

    // 位置の記録（ロールバック用、0.1秒ごとに4秒ぶん）
    if (now - work.lastHistAt > 100) {
      work.lastHistAt = now
      work.hist.push({ t: now, x: H.x, y: H.y, z: H.z })
      while (work.hist.length && work.hist[0].t < now - 4000) work.hist.shift()
    }

    // 同意していない人がアリーナにいたら外へ（0.5秒ごと）
    if (now - work.guardAt > 500) {
      work.guardAt = now
      if (!s.consent && isRoomZone(live.zone)) teleportOnce(LOBBY_RETURN)
      if (a && a.kind !== 'ban' && !(a.kind === 'down' && downRule.keep) && (live.zone === 'lobby' || live.zone === 'outside')) endDebuff('アリーナの外へ出た')
    }

    if (!a) {
      work.out = null
      live.out = null
      return
    }

    // --- 終わりの判定 ---
    if (now >= a.until) {
      endDebuff('時間切れ')
      return
    }
    if (DEFS[a.kind].helpable && incoming.help > a.startS) {
      endDebuff('助けてもらった')
      return
    }
    if (a.kind === 'ban' && incoming.appeal > a.startS) {
      endDebuff('異議が通った')
      return
    }
    if (a.kind === 'floor' && H.y < -2) {
      endDebuff('地下に落ちた')
      return
    }

    // --- ロールバック: 2.5秒ごとに2秒前の位置へ ---
    if (a.kind === 'rollback' && now - a.start > 600 && now - Math.max(work.lastRollbackAt, a.start) > ROLLBACK_EVERY) {
      work.lastRollbackAt = now
      const target = [...work.hist].reverse().find((h) => h.t <= now - ROLLBACK_BACK)
      if (target) teleportOnce([target.x, target.y, target.z])
    }

    // --- 移動の乗っ取り ---
    const out = DEFS[a.kind].group === 'move' ? outputFor(a.kind, ix, iz, now, dt) : null
    if (!lab.get().active) return
    work.out = out
    live.out = out
    if (out) {
      // 計測（デバフ1回ぶん）
      if (live.ratio !== null) {
        run.sumRatio += live.ratio
        run.nRatio++
      }
      if (live.dir !== null) {
        run.sumDir += live.dir
        run.nDir++
      }
      run.sumSpeed += live.actual
      run.nSpeed++
      run.jitSq += jc * jc
      run.nJit++
    }
    if (out && a.method === 'A') {
      // 空中では乗っ取らない（teleport は上下の速さを0にするので、落ちる・跳ぶが止まってしまう）
      if (!m.isGrounded || !work.anchor) {
        work.anchor = { x: H.x, z: H.z }
        if (!m.isGrounded) return
      }
      live.driftCm = Math.hypot(H.x - work.anchor.x, H.z - work.anchor.z) * 100
      const b = ROOM_BOUNDS[work.room]
      work.anchor.x = clamp(work.anchor.x + out.x * dt, b.x0 + 0.5, b.x1 - 0.5)
      work.anchor.z = clamp(work.anchor.z + out.z * dt, b.z0 + 0.5, b.z1 - 0.5)
      ctx.teleport({ position: [work.anchor.x, H.y, work.anchor.z] })
      work.tpWin.push(now)
      run.teleports++
    }
  })
  return null
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

/** 地下から戻るなど、単発で飛ぶとき */
export function teleportTo(p: [number, number, number], yaw?: number) {
  teleportOnce(p, yaw)
}
