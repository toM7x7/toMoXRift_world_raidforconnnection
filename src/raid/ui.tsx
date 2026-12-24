/**
 * 押す台（Desk）と、踏む円（StepPad）。
 * 台の札は台の一部として Interactable の中に入れる（札が押す面をふさがないように）。
 */
import { useFrame } from '@react-three/fiber'
import { CuboidCollider, RigidBody } from '@react-three/rapier'
import { Interactable, useUsers } from '@xrift/world-components'
import { useEffect, useMemo, useRef } from 'react'
import { CatmullRomCurve3, ExtrudeGeometry, LatheGeometry, Shape, Vector2, Vector3 } from 'three'
import { CARDS, CARD_IDS, type CardId } from './content'
import { useStudio } from './fx'
import { FONT, makeCanvas, textTexture } from './text'

/** 札の上の端は床から約 1.05 m。目の高さ 0.9 m の人でも、奥の板が隠れないように低くしてある */
export const DESK_Y = 0.83
/** 台。nez-awas と同じ、裾の広がった白い胴と斜めの黒いガラス（同じ会社の受付機に見えるように） */
const stand = new LatheGeometry(
  new CatmullRomCurve3([[0.4, 0.07], [0.385, 0.14], [0.27, 0.4], [0.195, 0.54], [0.18, 0.62], [0.185, 0.67]].map(([r, y]) => new Vector3(r, y, 0))).getPoints(20).map((p) => new Vector2(p.x, p.y)), 32)
const foot = new LatheGeometry([[0.4, 0], [0.45, 0], [0.45, 0.06], [0.41, 0.09], [0, 0.09]].map(([r, y]) => new Vector2(r, y)), 32)
const PW = 1.02, PH = 0.56
function slab(w: number, h: number, r: number, depth: number) {
  const s = new Shape()
  const x = w / 2, y = h / 2
  s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.absarc(x - r, -y + r, r, -Math.PI / 2, 0, false)
  s.lineTo(x, y - r); s.absarc(x - r, y - r, r, 0, Math.PI / 2, false)
  s.lineTo(-x + r, y); s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI, false)
  s.lineTo(-x, -y + r); s.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5, false)
  return new ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2, curveSegments: 8 })
}
const back = slab(PW + 0.03, PH + 0.03, 0.1, 0.05)
const paintPanel = (text: string, sub: string, color: string, on: boolean) => {
  const c = makeCanvas(768, 422)
  const { g } = c
  g.beginPath()
  g.roundRect(2, 2, 764, 418, 72)
  const bg = g.createLinearGradient(0, 0, 0, 422)
  bg.addColorStop(0, on ? '#14264a' : '#1b2231'); bg.addColorStop(1, '#070d1c')
  g.fillStyle = bg
  g.fill()
  g.lineWidth = 7
  g.strokeStyle = on ? color : '#4a5468'
  g.stroke()
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  let px = 118
  do g.font = `900 ${px -= 4}px ${FONT}`
  while (g.measureText(text).width > 660)
  g.fillStyle = on ? color : '#8b96aa'
  g.fillText(text, 384, sub ? 172 : 211)
  let q = 60
  do g.font = `bold ${q -= 2}px ${FONT}`
  while (g.measureText(sub).width > 670)
  g.fillStyle = on ? '#f2f6ff' : '#8b96aa'
  g.fillText(sub, 384, 306)
  c.tex.needsUpdate = true
  return c.tex
}

const MOST = { bars: Math.max(...CARD_IDS.map((k) => CARDS[k].bars)), dps: Math.max(...CARD_IDS.map((k) => CARDS[k].dps)), reach: Math.max(...CARD_IDS.map((k) => CARDS[k].reach)) }
/** 権限カードの札：名前・役目・3 本の棒。6 枚を見くらべられるよう、同じ場所に同じ物を置く */
const paintCard = (id: CardId, lit: boolean) => {
  const cv = makeCanvas(768, 422), { g } = cv, c = CARDS[id]
  g.beginPath(); g.roundRect(2, 2, 764, 418, 72)
  const bg = g.createLinearGradient(0, 0, 0, 422)
  bg.addColorStop(0, lit ? '#24406e' : '#14264a'); bg.addColorStop(1, '#070d1c')
  g.fillStyle = bg; g.fill()
  g.lineWidth = lit ? 14 : 7; g.strokeStyle = c.color; g.stroke()
  g.textBaseline = 'middle'; g.textAlign = 'left'
  g.font = `900 82px ${FONT}`; g.fillStyle = c.color; g.fillText(c.name, 48, 74, lit ? 440 : 670)
  if (lit) { g.beginPath(); g.roundRect(530, 40, 190, 68, 34); g.fillStyle = c.color; g.fill(); g.fillStyle = '#081121'; g.font = `900 44px ${FONT}`; g.textAlign = 'center'; g.fillText('装備中', 625, 77); g.textAlign = 'left' }
  g.font = `bold 50px ${FONT}`; g.fillStyle = '#fff'; g.fillText(c.role, 48, 156, 672)
  ;([['体力', c.bars, c.bars / MOST.bars, ''], ['攻撃', c.dps, c.dps / MOST.dps, ''], ['距離', c.reach, c.reach / MOST.reach, 'm']] as const).forEach(([name, v, k, unit], i) => {
    const y = 230 + i * 66
    g.font = `bold 44px ${FONT}`; g.fillStyle = '#c4d4ec'; g.fillText(name, 48, y)
    g.fillStyle = '#2b3b5c'; g.beginPath(); g.roundRect(162, y - 17, 420, 34, 10); g.fill()
    g.fillStyle = c.color; g.beginPath(); g.roundRect(162, y - 17, Math.max(24, 420 * k), 34, 10); g.fill()
    g.textAlign = 'right'; g.font = `900 50px ${FONT}`; g.fillStyle = '#fff'; g.fillText(v + unit, 720, y); g.textAlign = 'left'
  })
  cv.tex.needsUpdate = true
  return cv.tex
}

export function Desk({ at, id, text, sub, color, enabled, onPress, yaw = 0, lit = false, dark = false, size = 1, card }: { card?: CardId; at: [number, number, number]; id: string; text: string; sub: string; color: string; enabled: boolean; onPress: () => void; yaw?: number; lit?: boolean; dark?: boolean; size?: number }) {
  const tex = useMemo(() => (card ? paintCard(card, lit) : paintPanel(text, sub, color, enabled)), [text, sub, color, enabled, card, lit])
  useEffect(() => () => tex.dispose(), [tex])
  const env = useStudio()
  return (
    <group position={at} rotation-y={yaw} scale={size}>
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[0.45, 0.42, 0.3]} position={[0, 0.42, 0]} />
      </RigidBody>
      <Interactable key={`${id}:${text}:${enabled}`} id={id} interactionText={text} enabled={enabled} onInteract={onPress}>
        <group>
          <mesh geometry={foot}><meshStandardMaterial color="#31436c" roughness={0.45} metalness={0.5} envMap={env} envMapIntensity={0.6} /></mesh>
          <mesh geometry={stand} castShadow><meshStandardMaterial color={dark ? '#4a3630' : '#efece4'} roughness={0.32} envMap={env} envMapIntensity={0.6} /></mesh>
          <mesh position-y={0.1} rotation-x={-Math.PI / 2}><torusGeometry args={[0.415, 0.013, 6, 48]} /><meshBasicMaterial color={enabled ? color : '#4a5468'} toneMapped={false} /></mesh>
          <group position={[0, DESK_Y, 0.13]} rotation-x={-0.62}>
            <mesh geometry={back} position-z={-0.066} castShadow><meshStandardMaterial color={lit ? color : dark ? '#d39a45' : '#dcd8cf'} emissive={lit ? color : '#000'} emissiveIntensity={0.5} roughness={0.35} envMap={env} envMapIntensity={0.6} /></mesh>
            <mesh position-z={0.004}>
              <planeGeometry args={[PW, PH]} />
              <meshBasicMaterial map={tex} transparent toneMapped={false} />
            </mesh>
          </group>
        </group>
      </Interactable>
    </group>
  )
}

const PAD_R = 0.75
/** 踏んだ瞬間に1回だけ働く円 */
export function StepPad({ at, label, sub, color, onStep }: { at: [number, number, number]; label: string; sub: string; color: string; onStep: () => void }) {
  const users = useUsers()
  const inside = useRef(false)
  const tex = useMemo(() => textTexture(512, 256, [{ text: label, size: 84, color, bold: true }, { text: sub, size: 38, color: '#e8ecf0' }], null), [label, sub, color])
  useEffect(() => () => tex.dispose(), [tex])
  useFrame(() => {
    const p = users.getLocalMovement().position
    const on = Math.hypot(p.x - at[0], p.z - at[2]) < PAD_R && Math.abs(p.y - at[1]) < 1
    if (on && !inside.current) onStep()
    inside.current = on
  })
  return (
    <group position={[at[0], at[1] + 0.01, at[2]]}>
      <mesh rotation-x={-Math.PI / 2}>
        <ringGeometry args={[PAD_R - 0.07, PAD_R, 48]} />
        <meshBasicMaterial color={color} toneMapped={false} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, -0.002, 0]}>
        <circleGeometry args={[PAD_R - 0.07, 48]} />
        <meshBasicMaterial color="#1c2129" transparent opacity={0.75} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.003, PAD_R + 0.44]}>
        <planeGeometry args={[2.1, 1.05]} />
        <meshBasicMaterial map={tex} transparent toneMapped={false} depthWrite={false} />
      </mesh>
    </group>
  )
}
