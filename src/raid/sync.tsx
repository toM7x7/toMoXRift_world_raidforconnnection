import { preferHelp } from './attackInput'
/**
 * 部屋での共有。
 *   raid:me:<userId>:v1   … 本人だけが書く欄（同意・参加・いまのデバフ・鍵ごとのダメージ・権限カード・回線・抜け殻・申告）
 *   raid:help:<userId>:v1 … その人を「助ける」を押した時刻（サーバー時計）。だれでも書く
 *   raid:appeal:v1        … 「異議申し立て」を押した時刻。BAN 中の人が見て戻る
 * ほかの人の欄はこの端末の roster に集め、ボスの体力と BAN の狙いに使う。
 */
import { Billboard } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { Interactable, useInstanceState, useServerClock, useUsers, type User } from '@xrift/world-components'
import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import { type Group } from 'three'
import { DEFS, useLab, type Kind } from './debuffs'
import { incoming } from './engine'
import { makeCanvas, textTexture } from './text'
import { Cage } from './Traps'
import type { PartId } from './parts'

export interface Me {
  consent: boolean
  /** 参加したい（戦闘開始のときに参加者になる） */
  entry?: boolean
  kind: Kind | null
  startS: number
  untilS: number
  at: [number, number, number]
  fight: string
  /** 鍵ごとのダメージの合計（dmg はその合計） */
  dmg: number
  dmgK?: { gate: number; core: number; eye: number }
  /** 部位ごとのダメージの合計 */
  dmgP?: Partial<Record<PartId, number>>
  /** 権限カード・回線（本数と最大）・抜け殻（内部層にいる間の、広場の足元） */
  card?: string
  bars?: number
  barsMax?: number
  shell?: [number, number] | null
  /** ギミックへの申告。例: jump=どの回で跳んだか、rc:<試合>=自分で再接続した回数 */
  rep?: Record<string, string | number>
}
export const ME0: Me = { consent: false, kind: null, startS: 0, untilS: 0, at: [0, 0, 0], fight: '', dmg: 0, dmgK: { gate: 0, core: 0, eye: 0 }, rep: {}, shell: null }

/** この端末が知っている全員の欄（自分を含む） */
const rosterMap = new Map<string, Me & { name: string; self: boolean }>()
let rosterVer = 0
const rosterListeners = new Set<() => void>()
export const roster = {
  get: (id: string) => rosterMap.get(id),
  all: () => [...rosterMap.entries()].map(([id, v]) => ({ id, ...v })),
  put(id: string, v: Me & { name: string; self: boolean }) {
    rosterMap.set(id, v)
    rosterVer++
    rosterListeners.forEach((l) => l())
  },
  drop(id: string) {
    if (!rosterMap.delete(id)) return
    rosterVer++
    rosterListeners.forEach((l) => l())
  },
}
export function useRosterVersion() {
  return useSyncExternalStore(
    (l) => {
      rosterListeners.add(l)
      return () => rosterListeners.delete(l)
    },
    () => rosterVer,
  )
}

/** 自分の鍵ごとのダメージ（combat.tsx・監視室の作業が増やす） */
type KeyId = 'gate' | 'core' | 'eye'
const dmgState = { fight: '', k: { gate: 0, core: 0, eye: 0 } as Record<KeyId, number>, p: {} as Partial<Record<PartId, number>>, ver: 0 }
const dmgListeners = new Set<() => void>()
export const myDamage = () => dmgState
export function addDamage(fight: string, key: KeyId, amount: number, part?: PartId | null) {
  if (dmgState.fight !== fight) {
    dmgState.fight = fight
    dmgState.p = {}
    dmgState.k = { gate: 0, core: 0, eye: 0 }
  }
  dmgState.k[key] += amount
  if (part) dmgState.p[part] = (dmgState.p[part] ?? 0) + amount
  dmgState.ver++
  dmgListeners.forEach((l) => l())
}
/** ほかの人に見せる自分の値（権限カード・回線・抜け殻）。player.ts が書く */
const pubState: Pick<Me, 'card' | 'bars' | 'barsMax' | 'shell'> = { card: 'user', bars: 6, barsMax: 6, shell: null }
export function publish(patch: Partial<typeof pubState>) {
  let changed = false
  for (const [k, v] of Object.entries(patch) as [keyof typeof pubState, never][]) {
    if (JSON.stringify(pubState[k]) !== JSON.stringify(v)) {
      pubState[k] = v
      changed = true
    }
  }
  if (!changed) return
  dmgState.ver++
  dmgListeners.forEach((l) => l())
}
/** 自分の申告（協力の間のギミックが書く） */
const repState: Record<string, string | number> = {}
export function report(key: string, value: string | number) {
  if (repState[key] === value) return
  repState[key] = value
  dmgState.ver++
  dmgListeners.forEach((l) => l())
}
function useDmgVersion() {
  return useSyncExternalStore(
    (l) => {
      dmgListeners.add(l)
      return () => dmgListeners.delete(l)
    },
    () => dmgState.ver,
  )
}

export function RoomSync() {
  const { localUser, remoteUsers } = useUsers()
  const myId = localUser?.id ?? 'local'
  return (
    <>
      <SelfSync id={myId} name={localUser?.displayName ?? 'じぶん'} />
      <AppealWatch />
      {remoteUsers.map((u) => (
        <RemoteSlot key={u.id} user={u} />
      ))}
    </>
  )
}

function SelfSync({ id, name }: { id: string; name: string }) {
  const [, setMe] = useInstanceState<Me>(`raid:me:${id}:v1`, ME0)
  const [help] = useInstanceState<number>(`raid:help:${id}:v1`, 0)
  const consent = useLab((s) => s.consent)
  const entry = useLab((s) => s.entry)
  const active = useLab((s) => s.active)
  const dmgVer = useDmgVersion()

  useEffect(() => {
    incoming.help = help
  }, [help])

  useEffect(() => {
    const me: Me = {
      consent,
      entry,
      kind: active?.kind ?? null,
      startS: active?.startS ?? 0,
      untilS: active ? active.startS + (active.until - active.start) : 0,
      at: active?.at ?? [0, 0, 0],
      fight: dmgState.fight,
      dmg: dmgState.k.gate + dmgState.k.core + dmgState.k.eye,
      dmgK: { ...dmgState.k },
      dmgP: { ...dmgState.p },
      ...pubState,
      rep: { ...repState },
    }
    setMe(me)
    roster.put(id, { ...me, name, self: true })
  }, [consent, entry, active, dmgVer, id, name, setMe])
  useEffect(() => () => roster.drop(id), [id])
  return null
}

function AppealWatch() {
  const [appeal] = useInstanceState<number>('raid:appeal:v1', 0)
  useEffect(() => {
    incoming.appeal = appeal
  }, [appeal])
  return null
}

/** 「異議申し立て」（BAN 中の人を全員戻す） */
export function useAppeal() {
  const [, setAppeal] = useInstanceState<number>('raid:appeal:v1', 0)
  const clock = useServerClock()
  return () => setAppeal(clock.now())
}

function RemoteSlot({ user }: { user: User }) {
  const [me] = useInstanceState<Me>(`raid:me:${user.id}:v1`, ME0)
  const [, setHelp] = useInstanceState<number>(`raid:help:${user.id}:v1`, 0)
  const clock = useServerClock()
  const { getMovement, getAvatarHeight } = useUsers()
  const myConsent = useLab((s) => s.consent)
  useEffect(() => {
    roster.put(user.id, { ...me, name: user.displayName, self: false })
  }, [me, user.id, user.displayName])
  useEffect(() => () => roster.drop(user.id), [user.id])

  const head = useRef<Group>(null)
  useFrame(() => {
    const g = head.current
    const m = getMovement(user.id)
    if (!g || !m) return
    const h = getAvatarHeight?.(user.id)?.height ?? 1.7
    g.position.set(m.position.x, m.position.y + h + 0.45, m.position.z)
  })

  // 終わった時刻を過ぎたら、欄が書き換わる前でも消す
  const live = me.kind && clock.now() < me.untilS + 500 ? me.kind : null
  const label = useMemo(() => {
    if (!live) return null
    const d = DEFS[live]
    return textTexture(512, 160, [
      { text: d.tag, size: 54, color: d.color, bold: true },
      { text: d.revive ? 'そばに 3 秒いると起きる' : d.helpable && myConsent ? '押して助ける' : d.label, size: 32, color: '#fff' },
    ], 'rgba(10,12,18,0.78)')
  }, [live, myConsent])

  const antenna = useMemo(() => (me.consent ? antennaTexture(me.card ?? 'user', me.bars ?? 0, me.barsMax ?? 6) : null), [me.consent, me.card, me.bars, me.barsMax])
  return (
    <>
      <group ref={head}>
        {antenna && (
          <Billboard position={[0, -0.22, 0]}>
            <mesh>
              <planeGeometry args={[0.56, 0.14]} />
              <meshBasicMaterial map={antenna} transparent toneMapped={false} />
            </mesh>
          </Billboard>
        )}
        {label && live && (
          <Billboard>
            {DEFS[live].helpable && !DEFS[live].revive && myConsent ? (
              <Interactable key={`${user.id}:${me.startS}`} id={`raid-help-${user.id}`} interactionText={`${user.displayName} を助ける`} onInteract={() => {preferHelp();setHelp(clock.now())}}>
                <mesh>
                  <planeGeometry args={[0.9, 0.28]} />
                  <meshBasicMaterial map={label} transparent toneMapped={false} />
                </mesh>
              </Interactable>
            ) : (
              <mesh>
                <planeGeometry args={[0.9, 0.28]} />
                <meshBasicMaterial map={label} transparent toneMapped={false} />
              </mesh>
            )}
          </Billboard>
        )}
      </group>
      {live === 'cage' && <Cage at={me.at} />}
    </>
  )
}


/** 頭の上の札：権限カードの一文字と、回線（アンテナ）の本数 */
const CARD_STYLE: Record<string, { short: string; color: string }> = {
  defense: { short: '防', color: '#5aa0ff' }, exec: { short: '実', color: '#ff6060' }, remote: { short: 'リ', color: '#ffb040' },
  monitor: { short: '監', color: '#40e0c0' }, repair: { short: '修', color: '#7dffa8' }, user: { short: '一', color: '#b78cff' },
}
export function antennaTexture(card: string, bars: number, max: number) {
  const { g, tex } = makeCanvas(256,64)
  g.fillStyle = 'rgba(10,12,18,0.75)'
  g.fillRect(0, 0, 256, 64)
  const st = CARD_STYLE[card] ?? CARD_STYLE.user
  g.fillStyle = st.color
  g.font = 'bold 44px sans-serif'
  g.textBaseline = 'middle'
  g.fillText(st.short, 10, 34)
  const w = Math.min(20, 180 / Math.max(1, max))
  for (let i = 0; i < max; i++) {
    const h = 12 + (i / Math.max(1, max - 1)) * 36
    g.fillStyle = i < bars ? (bars <= 2 ? '#ff5050' : '#7dffa8') : '#3a404a'
    g.fillRect(64 + i * (w + 4), 56 - h, w, h)
  }
  return tex
}
