import type { Pen2D } from './text'
/**
 * 床の予告は各部屋1枚。描き直すのは発動時と、集合人数・認証状態が変わった時だけ。
 * 円の半径とインスタンスの境界を判定と共有し、負荷を分担する技だけまとめ役で判定する。
 */
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import type { Mesh, MeshBasicMaterial } from 'three'
import { once, raid, resultOf, submitResult } from './director'
import { ROOM_BOUNDS, type Room } from './layout'
import { applyEffect, say } from './player'
import { activeInstances } from './rules'
import { cacheCenter, checks, jointCheck, lanes, safeSpot, type NetworkShape } from './network'
import { FONT, makeCanvas } from './text'
import { blast } from './Blast'
import { surge } from './Surge'
import { cue } from './sound'

const mint = '#59ffcf', ember = '#ff7139'
type GroupState = ReturnType<typeof jointCheck>

function paint(g: Pen2D, room: Room, s: NetworkShape, safe: number, state?: GroupState) {
  const b = ROOM_BOUNDS[room]
  const w = b.x1 - b.x0, d = b.z1 - b.z0
  // 以降はすべて会場と同じ x,z（m）で描く。
  g.setTransform(32, 0, 0, 32, -b.x0 * 32, -b.z0 * 32)
  g.clearRect(b.x0, b.z0, w, d)
  const label = (x: number, z: number, h: number, text: string) => {
    g.save()
    g.translate(x, z)
    g.scale(h / 64, h / 64)
    g.font = `900 64px ${FONT}`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.lineJoin = 'round'
    g.strokeStyle = '#04282a'
    g.lineWidth = 10
    g.strokeText(text, 0, 0)
    g.fillStyle = '#fff'
    g.fillText(text, 0, 0)
    g.restore()
  }
  if (s.type === 'lane' || s.type === 'donut') {
    g.fillStyle = 'rgba(236,52,12,0.39)'
    g.fillRect(b.x0, b.z0, w, d)
    g.beginPath()
    for (let x = b.x0 - d; x < b.x1; x += 1.25) {
      g.moveTo(x, b.z0)
      g.lineTo(x + d, b.z1)
    }
    g.strokeStyle = 'rgba(255,133,56,0.65)'
    g.lineWidth = 0.25
    g.stroke()
  }
  if (s.type === 'lane') {
    const lane = lanes[safe], width = lane.x1 - lane.x0
    g.clearRect(lane.x0, b.z0, width, d)
    g.fillStyle = 'rgba(18,236,187,0.36)'
    g.fillRect(lane.x0, b.z0, width, d)
    g.strokeStyle = mint
    g.lineWidth = 0.22
    g.strokeRect(lane.x0, b.z0, width, d)
    lanes.forEach(({ x0, x1, name }, i) => {
      const x = (x0 + x1) / 2
      for (let z = b.z0 + 3; z < b.z1; z += 6) {
        // 複製された3系統。枝分かれした配線の先に、接続中のノードと切断された端子を描く。
        g.save()
        g.strokeStyle = i === safe ? mint : ember
        g.fillStyle = i === safe ? '#edfffd' : '#ffb071'
        g.lineWidth = 0.085
        for (const sign of [-1, 1]) {
          const bus = x + sign * ((x1 - x0) / 2 - 0.75)
          const node = x + sign * 2.3
          g.beginPath()
          g.moveTo(bus, z - 3)
          g.lineTo(bus, z - 1)
          g.lineTo(node, z)
          g.lineTo(bus, z + 1)
          g.lineTo(bus, z + 3)
          g.stroke()
          g.fillRect(node - 0.15, z - 0.15, 0.3, 0.3)
          if (i === safe) {
            for (let k = 0; k < 3; k++) g.fillRect(bus - 0.12, z - 2.5 + 0.38 * k, 0.24, 0.23)
          }
        }
        g.restore()
        if (i === safe) {
          g.beginPath()
          g.arc(x, z, 1.84, 0, 2 * Math.PI)
          g.stroke()
          label(x, z, 2, name)
          label(x, z + 2.39, 0.52, `インスタンス ${name}`)
        } else label(x, z, 2.6, '×')
      }
    })
    return
  }
  const spots = s.type === 'verify' ? checks : [s.type === 'stack' ? s : cacheCenter]
  spots.forEach(({ x, z }, i) => {
    const ready = s.type === 'verify' ? state?.pads[i] : state?.ok
    g.beginPath()
    g.arc(x, z, s.r, 0, 2 * Math.PI)
    g.save()
    g.clip()
    g.clearRect(x - s.r, z - s.r, 2 * s.r, 2 * s.r)
    g.fillStyle = ready ? 'rgba(42,255,184,0.64)' : 'rgba(2,189,168,0.42)'
    g.fill()
    g.restore()
    g.lineWidth = 0.17
    g.strokeStyle = ready ? '#fff' : mint
    g.stroke()
    // 内向きの矢印。認証済みの円にはチェックを入れる。
    g.save()
    g.translate(x, z)
    g.strokeStyle = ready ? mint : '#fff'
    g.lineWidth = 0.16
    for (let j = 0; j < 8; j++) {
      g.rotate(Math.PI / 4)
      g.beginPath()
      g.moveTo(-0.36, s.r + 0.6)
      g.lineTo(0, s.r + 0.26)
      g.lineTo(0.36, s.r + 0.6)
      g.stroke()
    }
    g.restore()
    if (s.type === 'verify') label(x, z, 1.16, ready ? '✓' : String(i + 1))
    if (s.type === 'stack' && state) {
      label(x, z - 0.97, 0.81, state.ok ? '接続完了' : '帯域シェア')
      label(x, z + 0.23, 1.28, `${state.got} / ${state.need}`)
      // 1人が接続するごとに、帯域ゲージのブロックが1つ埋まる。
      for (let j = 0; j < state.need; j++) {
        const left = x - state.need * 0.55 + j * 1.1
        g.fillStyle = '#04282a'
        g.fillRect(left, z + 1.24, 1, 0.53)
        g.fillStyle = j < state.got ? '#efffff' : '#37626b'
        g.fillRect(left + 0.07, z + 1.31, 0.86, 0.39)
      }
    }
    if (s.type === 'donut') {
      label(x, z + 3.4, 1.5, '安全')
      g.strokeStyle = ember
      g.lineWidth = 0.17
      g.beginPath()
      g.arc(x, z, s.r + 1.3, 0, Math.PI * 2)
      g.stroke()
    }
  })
}

export function NetworkWarnings({ room }: { room: Room }) {
  const b = ROOM_BOUNDS[room]
  const w = b.x1 - b.x0, d = b.z1 - b.z0
  const cv = useMemo(() => makeCanvas(w * 32, d * 32), [w, d])
  useEffect(() => () => cv.tex.dispose(), [cv])
  const mesh = useRef<Mesh>(null)
  const previous = useRef('')
  useFrame(() => {
    const m = mesh.current
    if (!m) return
    m.visible = false
    const inst = activeInstances(raid.b, raid.now, room).find(({ def }) => {
      const t = def.shape.type
      return t === 'lane' || t === 'donut' || t === 'stack' || t === 'verify'
    })
    if (!inst) return
    const s = inst.def.shape as NetworkShape
    const safe = inst.seed % lanes.length
    const alive = raid.present.filter((p) => p.room === room && !raid.downIds.has(p.id))
    const me = alive.find((p) => p.self)
    const after = inst.t - inst.warnMs
    const title = inst.def.name
    let state: GroupState | undefined
    if (s.type === 'lane' || s.type === 'donut') {
      if (me && after < 0) {
        const target = s.type === 'lane' ? `受付AI「緊急複製！ インスタンス ${lanes[safe].name} へ退避」` : 'キャッシュ圧縮　審判官の円内へ'
        say(`${target}　${safeSpot(s, inst.seed, me) ? '安全' : '移動！'}`, 300)
      }
      if (after >= 0) once(inst.key, () => {
        if (after < 700) { surge(room, s, safe); cue('boom') }
        if (!me) return
        const ok = safeSpot(s, inst.seed, me)
        say(`${title}　${ok ? '回避！' : '被弾'}`, 1200)
        if (!ok) applyEffect(inst.def.hit, title)
      })
    } else {
      state = jointCheck(s, alive, inst.def.hit.bars ?? 0)
      const unit = s.type === 'stack' ? '人' : '卓'
      const count = `${state.got}/${state.need}${unit}`
      if (me && after < 0 && !resultOf(inst.key)) {
        const hint = s.type === 'stack' ? '受付AI「帯域シェア！ インスタンス B 中央の円へ」' :
          state.need === 1 ? '二段階認証　どちらかの円へ' : '二段階認証　左右の円に分かれて'
        say(`${hint}　${count}`, 300)
      }
      // 発動時点の参加者と損失を確定。別の層から遅れて来た人や観戦者は含まない。
      if (after >= 0) {
        const { bars, ok } = state
        once(`check:${inst.key}`, () => {
          if (!raid.amLeader || resultOf(inst.key) || !alive.length) return
          const text = `${title}　${count}　${ok ? '成功' : '失敗'}`
          const loss = Object.fromEntries(alive.map((p) => [p.id, bars]))
          submitResult(inst, ok, text, loss)
        })
      }
      const result = resultOf(inst.key)
      if (result) once(inst.key, () => {
        // 集まれたら緑の柱、足りなければ赤い柱
        for (const c of s.type === 'stack' ? [s] : checks) blast(c.x, c.z, s.r, result.ok ? 'link' : 'data')
        cue(result.ok ? 'restore' : 'boom', undefined, 0, 0, result.ok ? 0.55 : 1)
        const bars = result.loss?.[raid.myId]
        if (!me || typeof bars !== 'number') return
        say(result.text, 1800)
        if (bars > 0) applyEffect({ bars }, title)
      })
    }
    if (after > 450) return
    const sig = `${inst.key}/${state?.got}/${state?.need}/${state?.pads}`
    if (sig !== previous.current) {
      previous.current = sig
      paint(cv.g, room, s, safe, state)
      cv.tex.needsUpdate = true
    }
    m.visible = true
    const material = m.material as MeshBasicMaterial
    material.opacity = after >= 0 ? 1 - after / 450 : 0.84 + 0.16 * Math.sin(inst.t * 0.007)
  })
  return (
    <mesh ref={mesh} position={[(b.x0 + b.x1) / 2, 0.042, (b.z0 + b.z1) / 2]} rotation-x={-Math.PI / 2} visible={false} renderOrder={1}>
      <planeGeometry args={[w, d]} />
      <meshBasicMaterial map={cv.tex} transparent depthWrite={false} toneMapped={false} />
    </mesh>
  )
}
