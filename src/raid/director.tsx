import type { Species } from './species'
import { resetSupport,tickSupport } from './support'
/**
 * 進行役。試合の状態（raid:battle:v1）を1つの欄にまとめ、**まとめ役の端末だけ**が書く。
 *
 * まとめ役＝参加者のうち、3つの層（広場・内部層・監視室）にいる人で ID がいちばん小さい人
 * （だれもいなければ、つながっている人の最小 ID）。毎フレーム同じ式で決まるので、抜けても通信なしで引き継ぐ。
 *
 * 毎フレーム、全員が同じ式で「鍵の残り・残り時間・だれがどの層にいるか」を計算して raid に置く。
 * まとめ役はそれに加えて、幕の切り替え・鍵の取り返し・勝ち負け・罰・ダメージの預かり・的の選択を書く。
 */
import { useFrame } from '@react-three/fiber'
import { useInstanceState, useServerClock, useUsers } from '@xrift/world-components'
import { useEffect, useRef } from 'react'
import { CARDS, type CardId } from './content'
import { lab } from './debuffs'
import { downRule, endDebuff, endListeners, live, teleportTo } from './engine'
import { BALCONY_SPOT, LOBBY_RETURN, roomOfZone, startSpot, zoneOf, type Room } from './layout'
import { clearDive, me as self, resetForBattle } from './player'
import {
  activeInstances, actKey, advanceClash, BATTLE0, PUSH_COST, diffOf, KEY_IDS, KEY_NAME, keyFloor, keysLeft, livesLeft, newBattle, reclock, remainS, RULES, spillAt, totals,
  type Battle, type DiffId, type Instance, type KeyId,
} from './rules'
import { report, roster } from './sync'
import { BREAK_MS, breakOf, castNeed, FLINCH_MS, partMax, partName, PART_IDS, PARTS, partsLeft, type BreakRoom, type PartId } from './parts'
import { speciesOf } from './species'
import { NEST_AT, nesting } from './stageRules'
import { advanceAir, airField, GATHER, INTRO_MS, newAir, unpackHits, unpackRing } from './air'

export interface Person { id: string; self: boolean; name: string; x: number; y: number; z: number; jumping: boolean; vy: number; room: Room | null }

/** みんなが読む「いま」の値（毎フレーム書き換える） */
export const raid = {
  preview: 'magma' as Species,
  /** ロビーで選んでいる相手が、空のくじらか */
  previewSky: false,
  /** 選んでいる難易度に、フライモードで戦う段があるか */
  previewAir: false,
  b: BATTLE0 as Battle,
  now: 0,
  myId: '',
  member: false,
  myRoom: null as Room | null,
  /** つながっている全員（同意している人）の位置と層 */
  everyone: [] as Person[],
  /** 参加者のうち、3つの層にいる人 */
  present: [] as Person[],
  /** 参加者のうち、つながっている人（ロビーにいる人も）。wiped＝その全員が倒れている */
  crew: [] as Person[],
  wiped: false,
  downIds: new Set<string>(),
  guardUntil: new Map<string, number>(),
  leaderId: '',
  amLeader: false,
  left: { gate: 0, core: 0, eye: 0 } as Record<KeyId, number>,
  /** 鍵ごとの合計ダメージ（詠唱止めの進みに使う） */
  tot: { gate: 0, core: 0, eye: 0 } as Record<KeyId, number>,
  /** 部位の残り（0..1） */
  part: {} as Partial<Record<PartId, number>>,
  remain: 0,
  n: 0,
  portOpen: false,
  portUntil: 0,
}

interface Api { commit: (patch: Partial<Battle>) => void; start: (diff: DiffId, species:Species, mode?: 'sky') => string }
let api: Api | null = null

export const resultOf = (key: string) => raid.b.log.find((l) => l.key === key)

/** まとめ役が、ギミック1回ぶんの結果を書く（勝ち・罰もここで決まる） */
export function submitResult(inst: Instance, ok: boolean, text: string, loss?: Record<string, number>) {
  if (!api || !raid.amLeader || raid.b.status !== 'running' || resultOf(inst.key)) return
  const b = raid.b
  const patch: Partial<Battle> = { log: [{ key: inst.key, g: inst.def.id, ok, text, ...(loss && { loss }) }, ...b.log].slice(0, 6) }
  if (ok && inst.def.reward === 'win') Object.assign(patch, { status: 'won', endS: raid.now, reason: '管理を取り返した', clock: { baseS: raid.now, remain: remainS(b, raid.now), rate: 0 } })
  api.commit(patch)
}
/** まとめ役が、的を選ぶギミックの的を書く */
export function commitPick(key: string, id: string) {
  if (!api || !raid.amLeader || raid.b.picks[key] !== undefined) return
  const picks = Object.fromEntries(Object.entries({ ...raid.b.picks, [key]: id }).slice(-8))
  api.commit({ picks })
}
export function startBattle(diff: DiffId, species:Species='magma', mode?: 'sky'): string {
  return api ? api.start(diff,species,mode) : '準備中'
}

/** 「1回だけ」の鍵（同じギミックの結果を二重に受けないため） */
const onceKeys = new Set<string>()
export function once(key: string, fn: () => void) {
  if (onceKeys.has(key)) return
  onceKeys.add(key)
  fn()
}

export function Director() {
  const [battle, setBattle] = useInstanceState<Battle>('raid:battle:v1', BATTLE0)
  const [port] = useInstanceState<{ until: number }>('raid:port:v1', { until: 0 })
  const clock = useServerClock()
  const users = useUsers()
  const myId = users.localUser?.id ?? 'local'
  const local = useRef<Battle | null>(null)
  const work = useRef({ bankAt: 0, pushAt: 0, emptySince: 0, guardAt: 0, seenFight: '', endedFight: '', reconn: 0, outSince: 0, wipeAt: 0 })

  // 接続切れが時間切れで終わった＝自分で再接続した。回数を自分の欄に書き、まとめ役が全員の合計を出す。体力は満たす
  useEffect(() => {
    const fn = (s: { kind: string; why: string }) => {
      if (s.kind !== 'down') return
      self.bars = self.max
      if (s.why !== '時間切れ' || !raid.b.fight) return
      work.current.reconn = Math.max(work.current.reconn, raid.b.used?.[raid.myId] ?? 0) + 1
      report(`rc:${raid.b.fight}`, work.current.reconn)
    }
    endListeners.add(fn)
    return () => {
      endListeners.delete(fn)
    }
  }, [])

  useEffect(() => {
    const commit = (patch: Partial<Battle>) => {
      const next = { ...raid.b, ...patch, seq: raid.b.seq + 1 }
      local.current = next
      raid.b = next
      setBattle(next)
    }
    api = {
      commit,
      start(diff,species,mode) {
        if (raid.b.status === 'running') return 'もう始まっている'
        if (!lab.get().consent || !lab.get().entry) return '先に「参加する」を押す'
        const connected = new Set([myId, ...users.remoteUsers.map((u) => u.id)])
        const ins = roster.all().filter((r) => r.consent && r.entry && connected.has(r.id))
        const members = [...new Set([...ins.map((r) => r.id), myId])].sort()
        if (members.length > RULES.maxMembers) return '参加は8人までです。観戦席もご利用ください'
        const cards: Record<string, CardId> = {}
        for (const id of members) {
          const c = (ins.find((r) => r.id === id)?.card ?? (id === myId ? self.card : 'user')) as CardId
          cards[id] = c in CARDS ? c : 'user'
        }
        const next = newBattle(Math.random().toString(36).slice(2, 10), members, cards, diff, clock.now(), species, mode)
        local.current = next
        raid.b = next
        setBattle(next)
        return ''
      },
    }
    return () => {
      api = null
    }
  }, [setBattle, clock, users, myId])

  useFrame(() => {
    const now = clock.now()
    if (local.current && battle.seq >= local.current.seq && battle.fight === local.current.fight) local.current = null
    if (local.current && battle.fight !== local.current.fight && battle.seq > 0 && battle.startS > local.current.startS) local.current = null
    const b = local.current ?? battle
    const w = work.current
    raid.b = b
    raid.now = now
    if (b.status !== 'running' || w.seenFight !== b.fight || !lab.get().consent) resetSupport()
    else tickSupport(now)
    raid.myId = myId
    raid.member = b.members.includes(myId)
    raid.n = b.members.length
    airField.host = b.status === 'running' && b.air?.kind === 'host' && b.act === 6
    raid.myRoom = roomOfZone(live.zone)

    // 位置と層（同意している人）
    const all = roster.all()
    const consent = new Map(all.map((r) => [r.id, r.consent]))
    const everyone: Person[] = []
    const m = users.getLocalMovement()
    if (lab.get().consent) everyone.push({ id: myId, self: true, name: users.localUser?.displayName ?? 'じぶん', x: m.position.x, y: m.position.y, z: m.position.z, jumping: m.isJumping, vy: m.verticalSpeed, room: raid.myRoom })
    for (const u of users.remoteUsers) {
      if (!consent.get(u.id)) continue
      const mv = users.getMovement(u.id)
      if (!mv) continue
      everyone.push({ id: u.id, self: false, name: u.displayName, x: mv.position.x, y: mv.position.y, z: mv.position.z, jumping: mv.isJumping, vy: mv.verticalSpeed, room: roomOfZone(zoneOf(mv.position.x, mv.position.y, mv.position.z)) })
    }
    everyone.sort((a, c) => (a.id < c.id ? -1 : a.id > c.id ? 1 : 0))
    raid.everyone = everyone
    raid.present = everyone.filter((p) => p.room && b.members.includes(p.id))
    raid.downIds = new Set(all.filter((r) => r.kind === 'down' && now < r.untilS).map((r) => r.id))
    if (lab.get().active?.kind === 'down') raid.downIds.add(myId)
    const connected = [myId, ...users.remoteUsers.map((u) => u.id)].sort()
    raid.leaderId = raid.present[0]?.id ?? connected[0]
    raid.amLeader = raid.leaderId === myId
    const dmg = new Map(all.filter((r) => r.fight === b.fight).map((r) => [r.id, r.dmgK]))
    const tot = totals(b, (id) => dmg.get(id))
    raid.tot = tot
    for (const id of PART_IDS) {
      const sum = b.fight ? all.reduce((s, r) => s + (r.fight === b.fight && b.members.includes(r.id) ? r.dmgP?.[id] ?? 0 : 0), 0) : 0
      raid.part[id] = b.broken?.[id] ? 0 : Math.max(0, 1 - sum / partMax(b, id))
    }
    raid.left = b.fight ? keysLeft(b, tot) : { gate: 0, core: 0, eye: 0 }
    raid.remain = remainS(b, now)
    self.lives = b.status === 'running' ? livesLeft(b) : 9
    downRule.keep = b.status === 'running' && raid.member
    // ── 接続切れの残り：全員が倒れても回数があれば、ID の小さい 1 人が早く戻って仲間を起こす。使い切ったら、仲間が起こすまで倒れたまま ──
    const mine = lab.get().active
    raid.crew = everyone.filter((p) => b.members.includes(p.id))
    raid.wiped = b.status === 'running' && raid.crew.length > 0 && raid.crew.every((p) => raid.downIds.has(p.id))
    w.wipeAt = raid.wiped ? w.wipeAt || performance.now() : 0
    if (downRule.keep && mine?.kind === 'down') {
      const left = mine.until - performance.now(), wait = RULES.wipeMs - (performance.now() - w.wipeAt)
      if (self.lives <= 0) { if (left < 60000) lab.setLeft(600000) }
      else if (raid.wiped && !self.solo && raid.crew[0].id === myId && left > wait + 300) lab.setLeft(Math.max(0, wait))
    }
    raid.portUntil = port.until
    raid.portOpen = b.status === 'running' && (b.done.eye || now < port.until)

    // ── 各自：試合が始まった・終わったときの移動 ──
    const t0 = performance.now()
    if (b.status === 'running' && w.seenFight !== b.fight) {
      w.seenFight = b.fight
      w.pushAt = 0
      w.reconn = 0
      w.outSince = 0
      endDebuff('試合開始')
      const i = b.members.indexOf(myId)
      if (i >= 0) {
        resetForBattle(b.cards[myId] ?? 'user', diffOf(b.diff).taken, b.members.length === 1)
        if (b.mode !== 'sky') teleportTo(startSpot(i), 0)
      } else if (lab.get().consent) teleportTo(BALCONY_SPOT, 0)
    }
    if ((b.status === 'won' || b.status === 'lost') && w.endedFight !== b.fight && now > b.endS + RULES.outroMs) {
      w.endedFight = b.fight
      endDebuff('試合終了')
      clearDive()
      if (live.zone !== 'lobby') teleportTo(LOBBY_RETURN, 0)
    }
    // 空の戦いが始まるとき、別の層にいる人は広場へ（飛ぶのは本人）
    if (b.status === 'running' && raid.member && b.air?.kind === 'host' && b.act === 6 && (raid.myRoom === 'inner' || raid.myRoom === 'meta') && t0 - w.guardAt > 250) {
      w.guardAt = t0
      clearDive()
      teleportTo([(b.members.indexOf(myId) % 4) * 2 - 3, 0, 8], 0)
    }
    const t = t0
    if (t - w.guardAt > 500) {
      w.guardAt = t
      // 試合中、参加者でない人が3つの層にいたら観戦席へ
      if (b.status === 'running' && !raid.member && lab.get().consent && raid.myRoom && raid.myRoom !== 'sky') teleportTo(BALCONY_SPOT, 0)
    }

    // ── ここから下は、まとめ役だけ ──
    if (!api || !raid.amLeader || b.status !== 'running' || now < b.startS) return
    const end = (status: 'won' | 'lost', reason: string) => api!.commit({ status, endS: now, reason, clock: { baseS: now, remain: raid.remain, rate: 0 } })
    if (raid.remain <= 0) return end('lost', 'メンテナンスが完了しました（時間切れ）')
    const present = raid.present
    // 負け：再接続を使い切って、全員が倒れた。場所は問わない（ロビーへ飛ばされた無事な人がいれば続く）
    // 無事な人がロビーから戻らないときは、誰もいなくなったときと同じ長さだけ待つ
    const out = livesLeft(b) <= 0 && present.length > 0 && present.every((p) => raid.downIds.has(p.id))
    w.outSince = out ? w.outSince || t : 0
    if (out && t - w.outSince > (raid.wiped ? 1500 : b.mode === 'sky' ? 45000 : 25000)) return end('lost', b.members.length > 1 ? '全員の接続が切れました' : '再接続を使い切りました')
    if (b.air?.phase === 0) {
      // 集合：フライモードに切り替えた人から空へ上がる
      const up = present.filter((p) => p.room === 'sky')
      if (now > b.startS + GATHER.giveUp) return end('lost', '空に上がった人がいませんでした')
      if (!up.length) return b.air.gatherAt ? api.commit({ air: { ...b.air, gatherAt: undefined } }) : undefined
      if (!b.air.gatherAt) return api.commit({ air: { ...b.air, gatherAt: now } })
      const all = b.members.filter((id) => connected.includes(id)).every((id) => up.some((p) => p.id === id))
      if (!all && now - b.air.gatherAt < GATHER.afterFirst) return
      const at = now + INTRO_MS
      return api.commit({ air: { ...b.air, phase: 1, phaseAt: at, baseAt: at }, clock: { ...b.clock, baseS: at } })
    }
    if (!present.length) {
      if (!w.emptySince) w.emptySince = t
      if (t - w.emptySince > (b.mode === 'sky' ? 45000 : 25000)) return end('lost', 'ユーザーがいなくなりました')
    } else w.emptySince = 0

    // ダメージの預かり（2 秒ごと。抜けた人の分を残す）
    if (t - w.bankAt > 2000) {
      w.bankAt = t
      const bank = { ...b.bank }
      let changed = false
      for (const id of b.members) {
        const v = dmg.get(id)
        if (!v) continue
        const cur = bank[id] ?? { gate: 0, core: 0, eye: 0 }
        if (KEY_IDS.some((k) => (v[k] ?? 0) > cur[k])) {
          bank[id] = { gate: Math.max(cur.gate, v.gate ?? 0), core: Math.max(cur.core, v.core ?? 0), eye: Math.max(cur.eye, v.eye ?? 0) }
          changed = true
        }
      }
      if (changed) api.commit({ bank })
    }
    // 自分で再接続した回数
    const used = { ...raid.b.used }
    for (const r of all) if (b.members.includes(r.id)) used[r.id] = Math.max(used[r.id] ?? 0, Number(r.rep?.[`rc:${b.fight}`] ?? 0) || 0)
    const reps = Object.values(used).reduce((s, n) => s + n, 0)
    if (reps > raid.b.reconn) api.commit({ reconn: reps, used })

    const cur = raid.b
    if (now < cur.actStartS) return
    // ── 空の戦い ──
    if (cur.act === 6 && cur.air) {
      const a = cur.air
      if (a.result) {
        if (cur.mode === 'sky') {
          if (now > a.end! + 8400) end('won', 'くじらを止めた')
        } else if (now > a.end! + 3200) api.commit({ act: 5, actStartS: now + 9000, clock: { baseS: now + 9000, remain: Math.max(20, raid.remain - (a.result === 'loss' ? 30 : 0)), rate: 2 } })
        return
      }
      if (t - w.pushAt < 160) return
      w.pushAt = t
      const { air, note } = advanceAir(cur, now, all.filter((p) => p.consent && cur.members.includes(p.id)).map((p) => ({ id: p.id, v: unpackHits(p.rep?.sky), ring: unpackRing(p.rep?.ring) })))
      if (air !== a) api.commit({ air, ...(note && { log: [{ key: `${cur.fight}:air:${cur.seq}`, ...note }, ...cur.log].slice(0, 6) }), ...(air.result && { clock: { baseS: now, remain: raid.remain, rate: 0 } }) })
      return
    }
    const clash=cur.clash
    if(clash && !clash.result){
      if(t-w.pushAt<160)return
      w.pushAt=t
      const next=advanceClash(clash,now,all.filter(p=>cur.members.includes(p.id)&&p.consent)
        .map(p=>({id:p.id,value:Number(p.rep?.['push:'+cur.fight]??0)})))
      if(next!==clash){
        const ok=next.result==='win'
        api.commit({clash:next,...(next.result?{
          log:[{key:cur.fight+':push',g:'push',ok,text:ok?'光を押し返した！':'押し負けた　残り時間 −'+PUSH_COST+'秒'},...cur.log].slice(0,6),
          clock:reclock(cur,now,{minus:ok?0:PUSH_COST})
        }:{})})
      }
      return
    }
    if(clash && now<(clash.end??now)+1600)return
    // 幕1 の半ばで、巨獣が広場を自分の巣に変える（一気に半分まで削れたときは飛ばす）
    if (cur.act === 1 && !cur.nestAt && raid.left.gate <= cur.keyMax.gate * NEST_AT && raid.left.gate > keyFloor(cur, 'gate') + 1e-9) {
      return api.commit({ nestAt: now, log: [{ key: `${cur.fight}:nest`, g: 'nest', ok: false, text: '広場が巨獣の巣に変わった' }, ...cur.log].slice(0, 6) })
    }
    // 詠唱と部位。止めた・壊したら敵が倒れ、予告中の技も消える
    for (const room of ['arena', 'inner'] as BreakRoom[]) {
      const key = room === 'arena' ? 'gate' : 'core'
      const cast = activeInstances(cur, now, room).find((i) => i.def.shape.type === 'cast' && i.t < i.warnMs)
      const people = present.filter((p) => p.room === room && !raid.downIds.has(p.id))
      const fall = (ms: number, by: string) => ({ ...cur.brk, [room]: { at: now, until: Math.max(now + ms, breakOf(cur, room, now)?.until ?? 0), by } })
      const c = cast && cur.casts?.[cast.key]
      if (cast && !c && people.length) {
        const need = castNeed(cur, room, people.map((p) => cur.cards[p.id] ?? 'user'), cast.warnMs)
        return api.commit({ casts: Object.fromEntries([...Object.entries(cur.casts ?? {}).slice(-3), [cast.key, { from: tot[key], need }]]) })
      }
      const gone = partsLeft(cur, key).find((id) => (raid.part[id] ?? 1) <= 0)
      if (gone) {
        const stop = !!cast
        return api.commit({
          broken: { ...cur.broken, [gone]: now }, brk: fall(stop ? BREAK_MS : FLINCH_MS, gone), stops: (cur.stops ?? 0) + (stop ? 1 : 0),
          log: [{ key: `${cur.fight}:part:${gone}`, g: 'part', ok: true, text: `${partName(gone, speciesOf(cur.species))}を破壊　${PARTS[gone].gain}` }, ...cur.log].slice(0, 6),
        })
      }
      if (cast && c && tot[key] - c.from >= c.need) {
        return api.commit({
          brk: fall(BREAK_MS, cast.def.id), stops: (cur.stops ?? 0) + 1,
          log: [{ key: cast.key, g: cast.def.id, ok: true, text: `${cast.def.name}を止めた` }, ...cur.log].slice(0, 6),
        })
      }
    }
    // 鍵を取り返した（幕4）
    if (cur.act === 4) {
      const newly = KEY_IDS.filter((k) => !cur.done[k] && raid.left[k] <= 0)
      if (newly.length) {
        const done = { ...cur.done }
        for (const k of newly) done[k] = true
        const log = [...newly.map((k) => ({ key: `${cur.fight}:key:${k}`, g: 'key', ok: true, text: `${KEY_NAME[k]}を取り返した` })), ...cur.log].slice(0, 6)
        // 上の難易度は、床を消して空へ逃げる。飛ぶのは参加者（フライモード）
        if (KEY_IDS.every((k) => done[k]) && diffOf(cur.diff).air) api.commit({ done, log, act: 6, actStartS: now + 1500, brk: undefined, air: newAir('host', cur.members.length, diffOf(cur.diff).hp, 1, now + 14000), clock: { baseS: now, remain: raid.remain, rate: 0 } })
        else if (KEY_IDS.every((k) => done[k])) api.commit({ done, log, act: 5, actStartS: now + RULES.actGapMs, clock: reclock(cur, now, { rate: 2 }) })
        else api.commit({ done, log })
      }
      return
    }
    // 幕1〜3：その幕の鍵が半分に届いたら次の幕へ
    const k = actKey(cur.act)
    if (k && !nesting(cur, now) && (clash || raid.left[k] <= keyFloor(cur, k) + 1e-9)) {
      if(cur.act===1 && !clash){
        const n=Math.max(1,present.filter(p=>p.room==='arena' && !raid.downIds.has(p.id)).length)
        api.commit({clash:{start:now,goal:6+3*(n-1),hits:{}}})
        return
      }
      // あふれた分は捨てる（次の幕でまとめて取り返されないように）
      const spill = { ...cur.spill, [k]: (cur.spill?.[k] ?? 0) + spillAt(cur, k, tot[k]) }
      api.commit({ act: (cur.act + 1) as Battle['act'], actStartS: now + RULES.actGapMs, spill, clash:undefined })
    }
  })
  return null
}
