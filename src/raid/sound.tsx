/**
 * 効果音と、受付AIの声。public/se-*・v-* の出どころは design/sound.md の表。
 * - 鳴らしたい所で cue('boom', x, y, z) と書く。描画も判定も待たせない。鳴らせなければ黙る
 * - 声は say('intrude') のように名前で呼ぶ。同時に 1 つだけ。話しているあいだは、ほかの音を少し下げる
 * - 出口は本体と共有の AudioContext。公式の useWorldAudio があればそれを、無い版では three の共有物を使う
 */
import * as XRift from '@xrift/world-components'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { AudioContext as ThreeAudio, FileLoader, Vector3, type Camera } from 'three'
import { raid } from './director'
import { live } from './engine'
import { isDown, me } from './player'
import { localPush } from './combat'
import { TURN, turnT } from './fx'
import { speciesOf, type Species } from './species'

/** files：順に鳴らすファイル。level：大きさ。near：ここまでは小さくしない（m）。far：小さくなる長さ（m）。long：ここで消す（秒） */
const CUES = {
  roar: { files: ['se-roar.mp3'], level: 0.75, near: 14, far: 26 },
  boom: { files: ['se-boom.mp3'], level: 0.95, near: 6, far: 22 },
  step: { files: ['se-step-1.mp3', 'se-step-2.mp3'], level: 0.5, near: 8, far: 16 },
  hit: { files: ['se-hit-1.mp3', 'se-hit-2.mp3', 'se-hit-3.mp3'], level: 0.36, near: 6, far: 20 },
  swing: { files: ['se-swing.mp3'], level: 0.4, near: 3, far: 10 },
  hurt: { files: ['se-hurt.mp3'], level: 0.7, near: 3, far: 10 },
  heal: { files: ['se-ok.mp3'], level: 0.42, near: 3, far: 10 },
  warn: { files: ['se-heart.mp3'], level: 0.75, near: 3, far: 10 },
  fire: { files: ['se-fire.mp3'], level: 0.8, near: 8, far: 30 },
  clash: { files: ['se-clash-1.mp3', 'se-clash-2.mp3', 'se-clash-3.mp3'], level: 0.5, near: 8, far: 24 },
  finish: { files: ['se-finish.mp3'], level: 0.95, near: 12, far: 40 },
  cage: { files: ['se-cage.mp3'], level: 0.85, near: 12, far: 40 },
  restore: { files: ['se-return.mp3'], level: 0.8, near: 12, far: 60 },
  win: { files: ['se-win.mp3'], level: 0.9, near: 20, far: 60 },
  bell: { files: ['se-bell-1.mp3'], level: 0.42, near: 3, far: 12 },
  chime: { files: ['se-bell-2.mp3'], level: 0.4, near: 3, far: 12 },
  // 巨獣の声と、現れたときの音は種類ごと
  roarMagma: { files: ['se-roar-magma.mp3'], level: 1.35, near: 14, far: 30 },
  roarFrost: { files: ['se-roar-frost.mp3'], level: 0.95, near: 14, far: 30 },
  roarStorm: { files: ['se-roar-storm.mp3'], level: 1.05, near: 14, far: 30 },
  // 技のたびの声は、咆哮の頭だけを使う
  growlMagma: { files: ['se-roar-magma.mp3'], level: 1.15, near: 14, far: 26, long: 1.5 },
  growlFrost: { files: ['se-roar-frost.mp3'], level: 0.85, near: 14, far: 26, long: 1.4 },
  growlStorm: { files: ['se-roar-storm.mp3'], level: 0.95, near: 14, far: 26, long: 1.6 },
  landMagma: { files: ['se-land-magma.mp3'], level: 0.95, near: 20, far: 60 },
  landFrost: { files: ['se-land-frost.mp3'], level: 0.95, near: 20, far: 60 },
  landStorm: { files: ['se-land-storm.mp3'], level: 1.05, near: 20, far: 60 },
  // カットイン
  cutFoe: { files: ['se-cut-foe.mp3'], level: 1.05, near: 9, far: 9 },
  cutBoss: { files: ['se-cut-boss.mp3'], level: 1.35, near: 9, far: 9 },
  cutAlly: { files: ['se-cut-ally.mp3'], level: 1.05, near: 9, far: 9 },
  cutWin: { files: ['se-cut-win.mp3'], level: 1.1, near: 9, far: 9 },
  // 部位が砕ける・大技が止まる・床が落ちる・大技の溜め・押し合いの決着
  crack: { files: ['se-crack.mp3'], level: 1.3, near: 14, far: 40 },
  stop: { files: ['se-stop.mp3'], level: 0.95, near: 14, far: 40 },
  fall: { files: ['se-fall.mp3'], level: 0.95, near: 14, far: 40 },
  charge: { files: ['se-charge.mp3'], level: 0.55, near: 12, far: 30 },
  push: { files: ['se-push.mp3'], level: 1.35, near: 14, far: 40 },
  glitch: { files: ['se-glitch-1.mp3'], level: 0.42, near: 9, far: 9 },
  corrupt: { files: ['se-glitch-2.mp3'], level: 0.45, near: 9, far: 9 },
  alarm: { files: ['se-alarm.mp3'], level: 0.4, near: 9, far: 9 },
  call: { files: ['se-call.mp3'], level: 0.4, near: 4, far: 10 },
} as const satisfies Record<string, { files: readonly string[]; level: number; near: number; far: number; long?: number }>
export type CueName = keyof typeof CUES
const kind = (s: Species) => (s === 'frost' ? 'Frost' : s === 'storm' ? 'Storm' : 'Magma') as 'Magma'
export const roarOf = (s = speciesOf(raid.b.species)): CueName => `roar${kind(s)}`
export const growlOf = (s = speciesOf(raid.b.species)): CueName => `growl${kind(s)}`
export const landOf = (s = speciesOf(raid.b.species)): CueName => `land${kind(s)}`
/** 受付AI の声。中身は public/v-*.mp3 */
export type VoiceName = 'hello' | 'stable' | 'intrude' | 'caged' | 'threat' | 'verdict' | 'erase' | 'shutdown' | 'back' | 'zero' | 'burst'
const VOICES: VoiceName[] = ['hello', 'stable', 'intrude', 'caged', 'threat', 'verdict', 'erase', 'shutdown', 'back', 'zero', 'burst']
const VOICE_LEVEL = 1.15
const LOOP = 'se-beam-loop.ogg'
/** 戦闘の曲（scripts/sound/bgm.py）。頭の 5 小節のあと、loop の間をくり返す。144 拍／分 */
const BGM = { file: 'bgm-battle.mp3', from: 25 / 3, to: 140 / 3, level: 0.44 }
/** 曲をいったん引っこめる、大きな音 */
const LOUD = new Set<CueName>(['roarMagma', 'roarFrost', 'roarStorm', 'landMagma', 'landFrost', 'landStorm', 'fire', 'finish', 'stop', 'fall', 'charge', 'cutBoss'])

interface Ask { name: CueName; at: [number, number, number] | null; gain: number; delay: number; rate: number }
const asks: Ask[] = []
/** 検査用。実際に鳴らそうとした回数 */
export const soundProbe = { asked: {} as Record<string, number>, loaded: 0, state: '', music: '' as '' | 'on' | 'low', level: 0 }
/** その声をいま鳴らせるか（音が起きていて、ファイルも読めている） */
const voices = new Set<string>()
export const canSay = (name: VoiceName) => soundProbe.state === 'running' && voices.has(`v-${name}.mp3`)
export function cue(name: CueName, x?: number, y = 1.5, z = 0, gain = 1, delay = 0, rate = 1) {
  if (asks.length < 24) asks.push({ name, at: x === undefined ? null : [x, y, z], gain, delay, rate })
  soundProbe.asked[name] = (soundProbe.asked[name] ?? 0) + 1
}

/** 受付AI が話す。前の声が残っていれば、そちらを消して話しはじめる */
const lines: { name: VoiceName; at: [number, number, number] | null; delay: number }[] = []
export function say(name: VoiceName, delay = 0, at: [number, number, number] | null = null) {
  lines.push({ name, at, delay })
  if (lines.length > 4) lines.shift()
  soundProbe.asked['v-' + name] = (soundProbe.asked['v-' + name] ?? 0) + 1
}
/** 鳴っている途中の音を消す（止めた大技の溜めなど） */
const quiet = new Set<CueName>()
export const hush = (name: CueName) => { quiet.add(name); for (let i = asks.length; i--;) if (asks[i].name === name) asks.splice(i, 1) }

interface Output { getContext(): AudioContext; getDestination(): AudioNode }
const shared = () => ThreeAudio.getContext() as unknown as AudioContext
const legacy: Output = { getContext: shared, getDestination: () => shared().destination }
const { useWorldAudio = () => legacy } = XRift as typeof XRift & { useWorldAudio?: () => Output }

const cam = new Vector3(), to = new Vector3(), right = new Vector3()
const MASTER = 0.62

export function Sound() {
  const out = useWorldAudio()
  const { baseUrl } = XRift.useXRift()
  const eng = useRef<{ c: AudioContext; master: GainNode; tail: AudioNode; bank: Map<string, AudioBuffer>; talk: { src: AudioBufferSourceNode; gain: GainNode; end: number } | null; on: { name: CueName; src: AudioBufferSourceNode; gain: GainNode }[] } | null>(null)
  const song = useRef<{ src: AudioBufferSourceNode; gain: GainNode; cut: BiquadFilterNode; dip: number; want: number; tone: number; rate: number } | null>(null)
  const loop = useRef<{ src: AudioBufferSourceNode; gain: GainNode } | null>(null)
  const seen = useMemo(() => ({ n: 0, bars: me.bars, fight: '', status: '', act: 0, clash: '', push: 0, done: '', turn: -1, last: new Map<string, number>() }), [])

  useEffect(() => {
    let gone = false
    const wake = () => {
      try {
        if (!eng.current) {
          const c = out.getContext()
          const master = c.createGain()
          master.gain.value = MASTER
          const comp = c.createDynamicsCompressor()
          comp.threshold.value = -15
          comp.ratio.value = 4
          master.connect(comp)
          comp.connect(out.getDestination())
          const bank = new Map<string, AudioBuffer>()
          eng.current = { c, master, tail: comp, bank, talk: null, on: [] }
          for (const f of [...Object.values(CUES).flatMap((q) => [...q.files]), ...VOICES.map((v) => `v-${v}.mp3`), LOOP, BGM.file]) {
            void new FileLoader().setResponseType('arraybuffer').loadAsync(baseUrl + f)
              .then((b) => c.decodeAudioData(b as ArrayBuffer))
              .then((b) => { if (!gone) { bank.set(f, b); voices.add(f); soundProbe.loaded = bank.size } })
              .catch(() => {})
          }
        }
        // iPhone は、電話や画面の切りかえのあと 'interrupted' で止まる。どちらも起こす
        if (eng.current.c.state !== 'running' && eng.current.c.state !== 'closed') void eng.current.c.resume().catch(() => {})
      } catch { /* 音なしで続ける */ }
    }
    // 指で触れたときに音を起こせるのは、離したとき（pointerup・touchend）だけ
    const wakes = ['pointerdown', 'pointerup', 'touchend', 'keydown'] as const
    for (const w of wakes) window.addEventListener(w, wake, { passive: true })
    return () => {
      gone = true
      for (const w of wakes) window.removeEventListener(w, wake)
      try {
        loop.current?.src.stop()
        loop.current?.gain.disconnect()
        song.current?.src.stop()
        song.current?.gain.disconnect()
        eng.current?.master.disconnect()
        eng.current?.tail.disconnect()
      } catch { /* もう無い */ }
      loop.current = null
      song.current = null
      eng.current = null
    }
  }, [out, baseUrl])

  const play = (a: Ask, camera: Camera) => {
    const e = eng.current
    if (!e || e.c.state !== 'running') return
    const q: { files: readonly string[]; level: number; near: number; far: number; long?: number } = CUES[a.name]
    const buf = e.bank.get(q.files[seen.n++ % q.files.length])
    if (!buf) return
    let k = 1, pan = 0
    if (a.at) {
      camera.getWorldPosition(cam)
      to.fromArray(a.at).sub(cam)
      const d = to.length()
      k = q.far / (q.far + Math.max(0, d - q.near))
      right.set(1, 0, 0).applyQuaternion(camera.quaternion)
      if (d > 0.5) pan = Math.max(-0.7, Math.min(0.7, to.normalize().dot(right)))
    }
    const level = q.level * a.gain * k * k
    if (level < 0.012) return
    const t = e.c.currentTime + 0.01 + a.delay
    const src = e.c.createBufferSource(), cut = e.c.createBiquadFilter(), g = e.c.createGain(), p = e.c.createStereoPanner()
    src.buffer = buf
    src.playbackRate.value = a.rate * (0.96 + Math.random() * 0.08)
    cut.type = 'lowpass'
    cut.frequency.value = Math.min(1500 + 17000 * k * k * Math.min(1, a.gain), e.c.sampleRate / 2)
    g.gain.value = level
    p.pan.value = pan
    src.connect(cut).connect(g).connect(p).connect(e.master)
    const mine = { name: a.name, src, gain: g }
    e.on.push(mine)
    src.onended = () => { for (const n of [src, cut, g, p]) n.disconnect(); e.on.splice(e.on.indexOf(mine), 1) }
    src.start(t)
    if (q.long) { g.gain.setValueAtTime(level, t + q.long * 0.55); g.gain.linearRampToValueAtTime(0, t + q.long); src.stop(t + q.long + 0.02) }
  }
  /** 声：前の声を消し、ほかの音を下げてから話す */
  const talk = (q: (typeof lines)[number], camera: Camera) => {
    const e = eng.current
    if (!e || e.c.state !== 'running') return
    const buf = e.bank.get(`v-${q.name}.mp3`)
    if (!buf) return
    const t = e.c.currentTime + 0.02 + q.delay
    if (e.talk && e.talk.end > t) { e.talk.gain.gain.setTargetAtTime(0, t - 0.02, 0.03); e.talk.src.stop(t + 0.15) }
    let k = 1
    if (q.at) { camera.getWorldPosition(cam); k = 9 / (9 + Math.max(0, cam.distanceTo(to.fromArray(q.at)) - 6)) }
    const src = e.c.createBufferSource(), gain = e.c.createGain()
    src.buffer = buf
    gain.gain.value = VOICE_LEVEL * k * k
    src.connect(gain).connect(e.tail)
    src.onended = () => { src.disconnect(); gain.disconnect() }
    src.start(t)
    e.talk = { src, gain, end: t + buf.duration }
    const low = MASTER * (1 - 0.45 * k)
    e.master.gain.cancelScheduledValues(t)
    e.master.gain.setTargetAtTime(low, t, 0.06)
    e.master.gain.setTargetAtTime(MASTER, t + buf.duration, 0.25)
  }

  useFrame(({ camera }) => {
    const { b } = raid
    const inPlay = live.zone !== 'lobby' || b.status !== 'running'
    // ── 試合の節目から、その場で鳴らす音を決める ──
    if (me.bars < seen.bars - 0.01 && seen.fight === b.fight) cue('hurt')
    if (me.bars > seen.bars + 0.01 && seen.fight === b.fight && b.status === 'running') cue('heal')
    seen.bars = me.bars
    const clash = b.clash ? (b.clash.result ?? 'on') : ''
    if (clash !== seen.clash) {
      if (clash === 'on') { cue(roarOf(), 0, 5, -10); cue('fire', 0, 3, -6) }
      if (clash === 'win') cue('push', 0, 4, -10)
      if (clash === 'loss') cue('boom')
      seen.clash = clash
    }
    const n = clash === 'on' ? localPush() : 0
    if (n > seen.push) cue('clash', undefined, 0, 0, 0.7 + 0.05 * n)
    seen.push = n
    const done = Object.values(b.done).filter(Boolean).length + ':' + b.fight
    if (done !== seen.done) {
      if (seen.fight === b.fight && !done.startsWith('0')) cue('restore')
      seen.done = done
    }
    if (b.status !== seen.status) {
      if (b.status === 'won' && seen.status === 'running') { cue('win'); cue('chime', undefined, 0, 0, 1, 0.9); cue('bell', undefined, 0, 0, 1, 2.15) }
      if (b.status === 'lost' && seen.status === 'running') { cue('warn'); cue('warn', undefined, 0, 0, 0.8, 0.8) }
      if (b.status === 'running') cue('chime')
      seen.status = b.status
    }
    seen.fight = b.fight
    // 裏切りの場面。時刻は fx.ts の TURN と同じ
    const t = turnT()
    if (t === null || t > TURN.end) seen.turn = -1
    else {
      const at = (ms: number, f: () => void) => { if (seen.turn < ms && t >= ms && t < ms + 900) f() }
      at(TURN.cage, () => cue('cage', 0, 3, -10))
      at(TURN.gone, () => cue('restore', 0, 3, -10, 0.7))
      at(TURN.host + 700, () => cue('bell', 0, 3, -10))
      at(TURN.glitch, () => { cue('warn'); cue('corrupt') })
      at(TURN.reveal, () => { cue('finish', 0, 4, -10, 0.9); cue('boom', 0, 2, -10) })
      at(TURN.reveal + 900, () => cue('warn'))
      seen.turn = t
    }
    // 押し合いのあいだ鳴り続ける光線
    const e = eng.current
    if (e && e.c.state === 'running') {
      const on = clash === 'on' && raid.myRoom === 'arena'
      const buf = e.bank.get(LOOP)
      if (on && !loop.current && buf) {
        const src = e.c.createBufferSource(), gain = e.c.createGain()
        src.buffer = buf
        src.loop = true
        gain.gain.value = 0
        gain.gain.setTargetAtTime(0.5, e.c.currentTime, 0.12)
        src.connect(gain).connect(e.master)
        src.start()
        loop.current = { src, gain }
      } else if (!on && loop.current) {
        const l = loop.current
        loop.current = null
        l.gain.gain.setTargetAtTime(0, e.c.currentTime, 0.15)
        l.src.stop(e.c.currentTime + 0.8)
        l.src.onended = () => l.gain.disconnect()
      }
      // ── 戦闘の曲。裏切りの場面と、勝ち負けが決まったあとは止める ──
      const c = e.c, turn = turnT(), tune = e.bank.get(BGM.file)
      const playing = b.status === 'running' && raid.now >= b.startS - 200 && live.zone !== 'lobby' && !(turn !== null && turn < TURN.mad)
      if (playing && !song.current && tune) {
        const src = c.createBufferSource(), cut = c.createBiquadFilter(), gain = c.createGain()
        src.buffer = tune
        src.loop = true
        src.loopStart = BGM.from
        src.loopEnd = BGM.to
        cut.type = 'lowpass'
        cut.frequency.value = 18000
        gain.gain.value = 0
        src.connect(cut).connect(gain).connect(e.master)
        // 試合の頭からなら前奏つき。途中から来た人・場面のあとは、くり返しの頭から
        src.start(0, raid.now - b.startS < 4000 ? 0 : BGM.from)
        song.current = { src, gain, cut, dip: 0, want: -1, tone: 18000, rate: 1 }
      } else if (!playing && song.current) {
        const m = song.current
        song.current = null
        m.gain.gain.setTargetAtTime(0, c.currentTime, 0.22)
        m.src.stop(c.currentTime + 1.4)
        m.src.onended = () => { m.gain.disconnect(); m.cut.disconnect() }
      }
      const m = song.current
      if (m) {
        // 大きな音のあいだは引っこめる。接続が切れているあいだは、こもらせる。残り 1 分で少し速くする
        const down = isDown(), want = BGM.level * (c.currentTime < m.dip ? 0.45 : 1) * (down ? 0.6 : 1), tone = down ? 700 : 18000, rate = raid.remain < 60 && !b.air ? 1.06 : 1
        if (want !== m.want) { m.gain.gain.setTargetAtTime(want, c.currentTime, want < m.want ? 0.06 : 0.35); m.want = want }
        if (tone !== m.tone) { m.cut.frequency.setTargetAtTime(tone, c.currentTime, 0.15); m.tone = tone }
        if (rate !== m.rate) { m.src.playbackRate.setTargetAtTime(rate, c.currentTime, 0.4); m.rate = rate }
        for (const a of asks) if (LOUD.has(a.name)) m.dip = Math.max(m.dip, c.currentTime + a.delay + 1.1)
      }
      soundProbe.music = !m ? '' : m.want < BGM.level ? 'low' : 'on'
      soundProbe.level = m?.gain.gain.value ?? 0
      soundProbe.state = e.c.state
    }
    const now = performance.now()
    if (quiet.size && e) { for (const o of e.on) if (quiet.has(o.name)) { o.gain.gain.setTargetAtTime(0, e.c.currentTime, 0.05); o.src.stop(e.c.currentTime + 0.4) } }
    quiet.clear()
    for (const q of lines.splice(0)) try { talk(q, camera) } catch { /* 音なしで続ける */ }
    for (const a of asks.splice(0)) {
      // 同じ音は 0.07 秒あける。ロビーにいる間、広場の音は壁ごしに小さくする
      if (now - (seen.last.get(a.name) ?? -1e9) < 70) continue
      seen.last.set(a.name, now)
      if (!inPlay && a.at) a.gain *= 0.4
      try { play(a, camera) } catch { /* 音なしで続ける */ }
    }
  })
  return null
}
