/**
 * 節目を見つけて、カットイン・受付AIの声・音を出す。raid を読むだけで、試合の状態は書かない。
 * 自分の接続切れや再接続の残りなど、読んで動く知らせは Bars の大きな文字のまま。
 */
import { useFrame } from '@react-three/fiber'
import { useMemo } from 'react'
import { Vector3 } from 'three'
import { INTRO_MS, RACK_GAIN, RACK_NAME } from './air'
import { PRESS, TOUCH } from './attackInput'
import { cutin, REVEAL_AT, useArt, type ArtId, type Cut } from './CutIn'
import { lab } from './debuffs'
import { raid } from './director'
import { currentSpecies } from './encounters'
import { live } from './engine'
import { TURN, turnT, WIN } from './fx'
import { hostAct } from './Host'
import { HOST_LOBBY } from './layout'
import { BREAK_MUL, partName, PARTS, type PartId } from './parts'
import { activeInstances, KEY_IDS, KEY_NAME, type KeyId } from './rules'
import { canSay, cue, hush, landOf, roarOf, say } from './sound'
import { BEASTS, speciesOf, type Species } from './species'
import { roster } from './sync'

/** 帯の色と、陰の色 */
const TONE = {
  magma: { main: '#ff6a2a', deep: '#a3151a' }, frost: { main: '#59dcff', deep: '#1a49b8' }, storm: { main: '#ffd23c', deep: '#6a2ac0' },
  judge: { main: '#c77dff', deep: '#4a1a9c' }, host: { main: '#ff4a3a', deep: '#8c0f2a' }, whale: { main: '#6fd0ff', deep: '#1a49b8' },
  dusk: { main: '#ffae6a', deep: '#8c2f3a' }, night: { main: '#a9b8ff', deep: '#2b2a8c' },
  good: { main: '#5ff0d4', deep: '#0b6aa8' }, gold: { main: '#ffd84a', deep: '#0d5f9a' }, broke: { main: '#ffc83c', deep: '#8a4a10' },
} as const
const near = (s: Species) => `${s}-1` as ArtId, open = (s: Species) => `${s}-2` as ArtId, limb = (s: Species) => `${s}-3` as ArtId, bare = (s: Species) => `${s}-4` as ArtId
/** 吠える顔。角を壊したあとは、角の無い絵 */
const mad = (s: Species) => (raid.b.broken?.horn ? bare(s) : open(s))
/** 部位破壊の帯：どの絵の、どこ（左下が 0）が壊れたか。最後の数は絵の高さ。腕・翼・腕輪の絵は右の分だけあり、左は返して使う */
const HORN = { magma: [0.7, 0.78, 1.45], frost: [0.64, 0.74, 1.35], storm: [0.57, 0.74, 1.4] } as const
const LIMB = { magma: [0.36, 0.55, 1.4], frost: [0.34, 0.52, 1.08], storm: [0.22, 0.5, 1.25] } as const
const JUDGE = { mask: { art: 'judge', at: [0.5, 0.46, 1.2] }, gavel: { art: 'judge-3', at: [0.47, 0.68, 1.15] }, scale: { art: 'judge-4', at: [0.5, 0.55, 1.15] } } as const
const RACK_AT = [[0.59, 0.86, 1.4], [0.78, 0.83, 1.4], [0.92, 0.7, 1.6]] as const
const wreck = (id: PartId, sp: Species): Pick<Cut, 'art' | 'at' | 'flip'> =>
  id === 'horn' ? { art: open(sp), at: HORN[sp] } : id === 'armL' || id === 'armR' ? { art: limb(sp), at: LIMB[sp], flip: id === 'armL' } : JUDGE[id]
/** 名前を 4 人ずつ並べる。長い名前は切る */
const names4 = (all: string[]) => {
  const short = all.map((n) => ([...n].length > 12 ? [...n].slice(0, 11).join('') + '…' : n))
  return [short.slice(0, 4), short.slice(4, 8)].filter((r) => r.length).map((r) => r.join('・')).join('\n')
}
/** 巣に変わるときの一行 */
const NEST = { magma: '広場が溶岩に沈む', frost: '広場が凍りつく', storm: '広場が雷雲にのまれる' } as const
/** 鍵を取り返すと変わること（rules.ts の決まりと同じ）と、知らせる案内役 */
const KEYS: Record<KeyId, { gain: string; art: ArtId }> = {
  gate: { gain: '放置チェックが来なくなった', art: 'raika' }, eye: { gain: 'ポートが開いたままになった', art: 'shell' }, core: { gain: '技の予告が長くなった', art: 'mint' },
}
const head = new Vector3()

export function Moments() {
  const s = useMemo(() => ({
    fight: '', arts: '', boss: '', intrude: '', cast: '', seen: new Set<string>(), broken: new Set<string>(), brkAt: 0, nest: 0, erase: '', agree: '', clash: 0, pushed: 0,
    turn: -1, keys: 0, won: '', lost: '', phase: -1, open: 0, burst: 0, burstEnd: 0, racks: 0, result: '', met: false,
  }), [])
  useFrame(({ camera, gl }) => {
    const { b, now } = raid, vr = gl.xr.isPresenting
    if (s.fight !== b.fight) {
      const first = s.fight === ''
      Object.assign(s, { fight: b.fight, cast: '', brkAt: 0, turn: -1, keys: KEY_IDS.filter((k) => b.done[k]).length, phase: -1, open: 0, burst: 0, burstEnd: 0, racks: 0, result: '' })
      s.seen.clear(); s.broken.clear()
      // 途中から入った人に、済んだ節目を見せない
      if (first && b.status !== 'running') return
    }
    // 絵は、参加する試合の分だけ読む。参加を押した人は、相手の 2 枚を先に読む。終わったら手放す
    const next = currentSpecies(), rest = b.status !== 'running' && (b.status === 'idle' || now > b.endS + 20000)
    const arts = b.status === 'running' && raid.member ? b.fight : !rest ? s.arts : lab.get().entry ? `next:${raid.previewSky ? 'sky' : next}` : ''
    if (s.arts !== arts) {
      s.arts = arts
      const sp = speciesOf(b.species)
      useArt(!arts ? [] : arts === 'next:sky' ? ['whale'] : arts.startsWith('next') ? [near(next), open(next)] : b.mode === 'sky' ? ['whale', 'raika'] : [near(sp), open(sp), limb(sp), bare(sp), 'raika', 'mint', 'shell', 'judge', 'judge-3', 'judge-4', 'nez-1', 'nez-2', 'nez-3', 'trio'])
    }
    // ── ロビー：初めて近づいたとき、受付AI があいさつする ──
    if (!s.met && live.zone === 'lobby' && b.status !== 'running' && canSay('stable')) {
      const [x, , z] = HOST_LOBBY
      camera.getWorldPosition(head)
      if (Math.hypot(head.x - x, head.z - z) < 7.5) { s.met = true; hostAct.greetAt = performance.now() + 1500; cue('call', x, 1.5, z); say('hello', 1.9, [x, 1.5, z]); say('stable', 3.1, [x, 1.5, z]) }
    }
    if (!raid.member) return
    const room = raid.myRoom, sp = speciesOf(b.species), beast = TONE[sp], fresh = (at: number, ms = 2500) => now >= at && now - at < ms
    const play = (c: Cut) => cutin(c)

    if (b.status === 'running' && b.mode !== 'sky') {
      // ── 襲来 ──
      if (b.act === 1 && s.intrude !== b.fight && now >= b.startS - 7300) { s.intrude = b.fight; if (now < b.startS - 5000) { say('intrude'); cue('alarm', undefined, 0, 0, 0.6) } }
      if (b.act === 1 && s.boss !== b.fight && now >= b.actStartS - 3300) {
        s.boss = b.fight
        if (now < b.actStartS - 1500) play({
          kind: 'boss', tag: '襲来', big: BEASTS[sp].name, small: (['horn', 'armL', 'armR'] as PartId[]).map((i) => partName(i, sp)).join('・') + 'を壊すと、技が弱くなる', art: near(sp), then: open(sp), ...beast,
          hear: () => { cue('cutBoss'); cue(landOf(sp), undefined, 0, 0, 0.8, 0.08); cue(roarOf(sp), undefined, 0, 0, 0.8, 1.0) },
        })
      }
      // ── 大技の詠唱 ──
      const inst = !b.clash && (room === 'arena' || room === 'inner') ? activeInstances(b, now, room).find((i) => i.def.shape.type === 'cast' && i.t < i.warnMs) : undefined
      if (inst && s.cast !== inst.key) {
        s.cast = inst.key
        if (inst.t < 2200) {
          const again = s.seen.has(inst.def.id), judge = room === 'inner', host = b.act === 4 && !judge
          s.seen.add(inst.def.id)
          play({
            kind: 'foe', tag: '大技', big: inst.def.name, small: `${Math.round(inst.warnMs / 1000)}秒で止めないと、${b.members.length > 1 ? '全員の体力が減る' : '体力が大きく減る'}`, short: again, ...(judge ? TONE.judge : host ? TONE.host : beast),
            ...(judge ? { art: 'judge' as ArtId } : host ? { art: 'nez-3' as ArtId } : b.broken?.horn ? { art: bare(sp) } : { art: near(sp), then: open(sp) }),
            hear: () => { cue('cutFoe'); if (!judge && !host) cue(roarOf(sp), undefined, 0, 0, 0.5, 0.28) },
          })
          if (judge) say('verdict', 0.5); else if (host) say('shutdown', 0.5)
          cue('charge', undefined, 0, 0, 1, Math.max(0, (inst.warnMs - inst.t) / 1000 - 6.6))
        }
      } else if (!inst && s.cast) { s.cast = ''; hush('charge') }
      // ── 部位破壊・大技を止めた ──
      const mine = room === 'inner' ? 'core' : 'gate'
      for (const [id, at] of Object.entries(b.broken ?? {}) as [PartId, number][]) {
        if (s.broken.has(id)) continue
        s.broken.add(id)
        if ((room !== 'arena' && room !== 'inner') || PARTS[id].key !== mine || !fresh(at)) continue
        s.brkAt = b.brk?.[room]?.at ?? 0
        cue('crack')
        // 砕ける所を先に見せてから、帯を出す
        play({ kind: 'break', tag: '部位破壊', big: `${partName(id, sp)}を破壊！`, small: PARTS[id].gain, ...wreck(id, sp), ...TONE.broke, after: 450, wait: 2200, hear: () => cue('cutAlly') })
      }
      const last = room === 'arena' || room === 'inner' ? b.brk?.[room] : undefined
      if (last && last.at !== s.brkAt) {
        s.brkAt = last.at
        if (fresh(last.at)) { hush('charge'); cue('stop'); play({ kind: 'ally', big: '大技を止めた！', small: `いまのうちに攻撃　ダメージ ${BREAK_MUL}倍`, art: 'raika', ...TONE.good, after: 350, hear: () => cue('cutAlly') }) }
      }
      // ── 床 ──
      if (b.nestAt && s.nest !== b.nestAt) { s.nest = b.nestAt; if (room === 'arena' && fresh(b.nestAt)) play({ kind: 'foe', big: NEST[sp], small: '床の外と赤いマスに注意', art: mad(sp), ...beast, after: 600, rank: 2, hear: () => { cue('cutFoe'); cue('fall', undefined, 0, 0, 0.7, 0.2) } }) }
      if (b.act === 4 && s.erase !== b.fight && now >= b.actStartS + 900) {
        s.erase = b.fight
        if (room === 'arena' && now - b.actStartS < 4000) { say('erase', 0.7); play({ kind: 'foe', big: '広場のデータを消去', small: '残った床で戦おう', art: 'nez-2', ...TONE.host, after: 500, hear: () => { cue('cutFoe'); cue('fall', undefined, 0, 0, 0.8, 0.2) } }) }
      }
      // ── 光の押し合い ──
      if (b.clash && s.clash !== b.clash.start) {
        s.clash = b.clash.start; s.pushed = 0
        if (room === 'arena' && fresh(b.clash.start)) play({ kind: 'versus', big: '光の押し合い', small: vr ? 'トリガー連打で押し返せ' : `連続${PRESS}で押し返せ`, art: mad(sp), against: 'raika', ...beast, hear: () => cue('cutBoss') })
      }
      if (b.clash?.result === 'win' && s.pushed !== b.clash.start) { s.pushed = b.clash.start; play({ kind: 'ally', big: '押し返した！', small: '巨獣を隔離する', art: 'raika', ...TONE.gold, hear: () => cue('cutWin') }) }
      // ── 裏切り ──
      const t = turnT()
      if (t !== null) {
        if (s.turn < TURN.shrink && t >= TURN.shrink && t < TURN.shrink + 900) say('caged')
        // 笑顔の帯を先に出し、赤い目に変わる瞬間を、会場の受付AIに合わせる
        const at = TURN.reveal - REVEAL_AT * 1000
        if (s.turn < at && t >= at && t < at + 700) {
          play({ kind: 'reveal', tag: '受付AI　nez-awas', big: '残る脅威は、\nユーザーの皆さまです。', art: 'nez-1', then: 'nez-2', ...TONE.host, hear: () => { cue('glitch', undefined, 0, 0, 1, REVEAL_AT - 0.45); cue('cutBoss', undefined, 0, 0, 1, REVEAL_AT - 0.03) } })
          say('threat', REVEAL_AT + 0.3)
        }
        s.turn = t
      }
      // ── 鍵 ──
      const done = KEY_IDS.filter((k) => b.done[k])
      if (done.length > s.keys && b.act === 4) done.slice(s.keys).forEach((k, i) => play({ kind: 'ally', tag: `鍵を取り返した ${s.keys + i + 1}／3`, big: `${KEY_NAME[k]}の鍵`, small: KEYS[k].gain, art: KEYS[k].art, ...TONE.gold, wait: 3500, hear: () => cue('cutWin') }))
      s.keys = done.length
      // 3 つめの鍵で幕が変わるので、そろった知らせに、次にすることを添える
      if (b.act === 5 && s.agree !== b.fight) {
        s.agree = b.fight
        if (now < b.actStartS + 1000) play({ kind: 'ally', tag: '鍵が 3 つそろった', big: '再起動に同意', small: b.members.length > 1 ? '合図で、全員いっしょにジャンプ' : '合図に合わせてジャンプ', art: 'trio', ...TONE.gold, wait: 3500, hear: () => cue('cutWin') })
      }
    }

    // ── 空の戦い ──
    const a = b.status === 'running' && b.act === 6 ? b.air : undefined
    if (a) {
      const whale = a.kind === 'whale', racks = Object.keys(a.broken).length, fly = vr || TOUCH ? 'フライモードに切り替えて空へ' : 'F キーで浮いて、空へ'
      if (s.phase !== a.phase) {
        s.phase = a.phase
        if (!whale && now < a.phaseAt - 9000) { play({ kind: 'foe', tag: '床が消える', big: '空の戦い', small: fly, art: 'nez-3', ...TONE.host, rank: 5, hear: () => { cue('cutBoss'); cue('fall', undefined, 0, 0, 0.8, 0.2) } }) }
        if (whale && a.phase === 1 && now < a.phaseAt) play({ kind: 'boss', tag: '空のレイド', big: 'クラウドくじら', small: '頭・背中・尾のラックを壊すと、技が弱くなる', art: 'whale', ...TONE.whale, after: Math.max(0, a.phaseAt - INTRO_MS + 2600 - now), hear: () => { cue('cutBoss'); cue('roar', undefined, 0, 0, 1, 0.3) } })
        if (whale && a.phase > 1 && now < a.phaseAt + 500) play({ kind: 'foe', big: a.phase === 2 ? '夕方のメンテナンス' : '深夜のメンテナンス', small: a.phase === 2 ? 'くじらが雲の下へ潜る。柱から離れよう' : '技が重なる。まず避けよう', art: 'whale', ...(a.phase === 2 ? TONE.dusk : TONE.night), rank: 5, hear: () => { cue('cutFoe'); cue('roar', undefined, 0, 0, 1, 0.3) } })
      }
      if (a.open && a.open.at !== s.open) { s.open = a.open.at; if (fresh(a.open.at) && a.open.by === 'ring') play({ kind: 'ally', big: 'シールドを消した！', small: 'いまのうちに攻撃', art: 'raika', ...TONE.good, hear: () => { cue('cutAlly'); cue('finish') } }) }
      if (a.burst && !a.result && a.burst.at !== s.burst && now >= a.burst.at) { s.burst = a.burst.at; if (fresh(a.burst.at)) { say('burst', 0.4); play({ kind: 'foe', tag: '大技', big: '一括送信', small: '15秒で止めないと、全員の体力が減る', art: 'whale', ...TONE.host, hear: () => { cue('cutFoe'); cue('roar', undefined, 0, 0, 0.8, 0.3) } }) } }
      if (a.burst?.end && a.burst.end !== s.burstEnd) { s.burstEnd = a.burst.end; if (fresh(a.burst.end) && a.burst.ok) play({ kind: 'ally', big: '送信を止めた！', small: 'いまのうちに攻撃', art: 'raika', ...TONE.good, hear: () => { cue('cutAlly'); cue('stop') } }) }
      if (racks !== s.racks) {
        if (racks > s.racks) { const i = [0, 1, 2].filter((k) => a.broken[k]).sort((q, r) => a.broken[r]! - a.broken[q]!)[0]; if (fresh(a.broken[i]!)) { cue('crack'); play({ kind: 'break', tag: '部位破壊', big: `${RACK_NAME[i]}を破壊！`, small: RACK_GAIN[i], art: 'whale', at: RACK_AT[i], ...TONE.broke, after: 450, wait: 2200, hear: () => cue('cutAlly') }) } }
        s.racks = racks
      }
      if ((a.result ?? '') !== s.result) {
        s.result = a.result ?? ''
        if (a.result === 'win') play({ kind: 'ally', big: whale ? 'くじらを止めた！' : '空から落とした！', small: whale ? '預けられていたデータが戻ってくる' : '床が戻る。フライモードを切って降りよう', art: 'raika', ...TONE.gold, wait: 3000, rank: 6, after: whale ? 0 : 900, hear: () => { cue('cutWin'); cue('finish'); if (whale) cue('restore', undefined, 0, 0, 1, 1.6) } })
      }
    }
    // ── 結果 ──
    if (b.status === 'won' && b.mode !== 'sky' && s.won !== b.fight && now >= b.endS + WIN.said) {
      s.won = b.fight
      if (now < b.endS + WIN.said + 2500) {
        const names = new Map(roster.all().map((r) => [r.id, r.name]))
        play({ kind: 'clear', tag: 'レイド達成', big: '再接続完了！', small: names4(b.members.map((id) => names.get(id) ?? '退室')), art: 'trio', ...TONE.gold, wait: 3000, hear: () => cue('cutWin') })
        say('back', 0.9)
      }
    }
    if (b.status === 'lost' && s.lost !== b.fight && now >= b.endS + 1700) { s.lost = b.fight; if (now < b.endS + 4000 && b.mode !== 'sky') say('zero') }
  })
  return null
}
