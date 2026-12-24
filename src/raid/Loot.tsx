/**
 * 幕4 の nez-awas が身につける、奪った 3 つの力。
 *   受付系＝巨獣の爪の籠手（両手）、判断系＝審判官の木槌（右肩の上）、監視系＝背中の目の輪
 * 鍵を 1 つ取り返すと、その力が割れて落ちる。寸法は Host.tsx の座標（高さ約 6 m）。
 */
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import { DoubleSide, MeshBasicMaterial, MeshStandardMaterial, TorusGeometry, type Group } from 'three'
import { clawGlove } from './beast/magmaParts'
import { currentSpecies } from './encounters'
import { back, useStudio } from './fx'
import { gavel } from './Judge'
import { shatter } from './Shatter'
import { makeCanvas } from './text'
import type { KeyId } from './rules'

/** 0＝ない、1＝身につけている */
export type LootState = Record<KeyId, number>
const TAU = Math.PI * 2, EYES = 9
const HOT: Record<KeyId, string> = { gate: '#ff7a3c', core: '#ff8df0', eye: '#5affdc' }

const eyeTexture = () => {
  const c = makeCanvas(256, 160), g = c.g
  g.beginPath(); g.moveTo(8, 80); g.quadraticCurveTo(128, -34, 248, 80); g.quadraticCurveTo(128, 194, 8, 80); g.closePath()
  g.fillStyle = '#06131c'; g.fill()
  g.save(); g.clip()
  const r = g.createRadialGradient(128, 80, 4, 128, 80, 66)
  r.addColorStop(0, '#fbffe9'); r.addColorStop(0.35, '#6cffdf'); r.addColorStop(0.75, '#0d8f86'); r.addColorStop(1, '#06262f')
  g.fillStyle = r; g.beginPath(); g.arc(128, 80, 66, 0, TAU); g.fill()
  g.fillStyle = '#02090d'; g.beginPath(); g.ellipse(128, 80, 11, 48, 0, 0, TAU); g.fill()
  g.fillStyle = '#ffffffcc'; g.beginPath(); g.arc(106, 56, 9, 0, TAU); g.fill()
  g.restore()
  g.lineWidth = 9; g.strokeStyle = '#ffcf7a'
  g.beginPath(); g.moveTo(8, 80); g.quadraticCurveTo(128, -34, 248, 80); g.quadraticCurveTo(128, 194, 8, 80); g.closePath(); g.stroke()
  c.tex.needsUpdate = true
  return c
}

function useLootMaterials() {
  const env = useStudio()
  const m = useMemo(() => ({
    gold: new MeshStandardMaterial({ color: '#e2b566', roughness: 0.25, metalness: 0.95 }),
    wood: new MeshStandardMaterial({ color: '#4a1a3a', roughness: 0.38, metalness: 0.25 }),
    seal: new MeshBasicMaterial({ color: '#ff8df0', toneMapped: false }),
    aura: new MeshBasicMaterial({ color: '#0d5a62', toneMapped: false, transparent: true, opacity: 0.8, depthWrite: false, side: DoubleSide }),
  }), [])
  useEffect(() => { m.gold.envMap = m.wood.envMap = env; m.gold.needsUpdate = m.wood.needsUpdate = true }, [env, m])
  useEffect(() => () => Object.values(m).forEach((x) => x.dispose()), [m])
  return m
}

/** 値が 1 から落ちたら、その場で割る */
function useDrop(key: KeyId, get: () => number, ref: React.RefObject<Group | null>) {
  const was = useRef(0)
  return () => {
    const k = get(), g = ref.current
    if (!g) return 0
    if (was.current > 0.9 && k <= 0 && g.visible) shatter(g, HOT[key], 0.7)
    was.current = k
    g.visible = k > 0.01
    return k
  }
}

/** 手袋の上にかぶさる爪。手袋と同じ座標（指が +Y） */
export function ClawGlove({ get }: { get: () => number }) {
  const g = useRef<Group>(null)
  // どの巨獣から奪ったかで爪が変わる
  const [species, setSpecies] = useState(currentSpecies)
  const mesh = useMemo(() => clawGlove(species).finish(), [species])
  useEffect(() => () => mesh.dispose(), [mesh])
  const step = useDrop('gate', get, g)
  useFrame(() => { if (currentSpecies() !== species) setSpecies(currentSpecies()); const k = step(); if (k) g.current!.scale.setScalar(Math.max(0.01, back(k))) })
  return <group ref={g} visible={false}><mesh geometry={mesh} castShadow><meshStandardMaterial vertexColors roughness={0.62} metalness={0.06} side={DoubleSide} emissive={species === 'magma' ? '#3a0f04' : species === 'frost' ? '#0a3a5a' : '#4a3204'} emissiveIntensity={0.4} /></mesh></group>
}

/** 右肩の上に浮かぶ木槌。力をためると振り上がり、打つと落ちる */
export function StolenGavel({ get, charge }: { get: () => number; charge: () => number }) {
  const g = useRef<Group>(null)
  const geo = useMemo(gavel, [])
  const m = useLootMaterials()
  useEffect(() => () => Object.values(geo).forEach((x) => x.dispose()), [geo])
  const step = useDrop('core', get, g)
  useFrame(({ clock }) => {
    const k = step(), t = clock.elapsedTime, c = charge()
    if (!k) return
    g.current!.position.set(-3.15 - 0.2 * c, 4.1 + 0.16 * Math.sin(t * 1.3) + 0.9 * c, 0.2 - 0.4 * c)
    g.current!.rotation.set(-0.15 - 0.55 * c, 0.5, 0.42 + 0.06 * Math.sin(t * 0.9))
    g.current!.scale.setScalar(Math.max(0.01, back(k) * 0.92))
    m.seal.color.set('#ff8df0').multiplyScalar(0.8 + c)
  })
  return <group ref={g} visible={false}>
    <mesh geometry={geo.head} material={m.wood} castShadow /><mesh geometry={geo.grip} material={m.gold} castShadow />
    <mesh geometry={geo.trim} material={m.gold} /><mesh geometry={geo.seals} material={m.seal} />
  </group>
}

/** 背中で回る目の輪。目はいつもまっすぐ立って、順にまばたきする */
export function EyeRing({ get, charge }: { get: () => number; charge: () => number }) {
  const g = useRef<Group>(null), ring = useRef<Group>(null)
  const m = useLootMaterials()
  const art = useMemo(eyeTexture, [])
  const hoop = useMemo(() => [new TorusGeometry(3.5, 0.075, 8, 96), new TorusGeometry(2.72, 0.045, 8, 96)], [])
  useEffect(() => () => { art.tex.dispose(); hoop.forEach((x) => x.dispose()) }, [art, hoop])
  const step = useDrop('eye', get, g)
  useFrame(({ clock }) => {
    const k = step(), t = clock.elapsedTime, c = charge()
    if (!k) return
    g.current!.scale.setScalar(Math.max(0.01, back(k)))
    ring.current!.children.forEach((e, i) => {
      const a = (i / EYES) * TAU + t * (0.16 + 0.5 * c), blink = Math.pow(Math.max(0, Math.sin(t * 1.1 - i * 0.7)), 60)
      e.position.set(Math.cos(a) * 3.12, Math.sin(a) * 3.12, 0.06)
      e.scale.set(1, Math.max(0.06, 1 - blink), 1)
    })
    m.aura.color.set('#0d5a62').multiplyScalar(0.9 + 0.25 * Math.sin(t * 2) + 1.4 * c)
  })
  return <group ref={g} visible={false} position={[0, 4.35, -1.35]}>
    {hoop.map((h, i) => <mesh key={i} geometry={h} material={m.gold} castShadow />)}
    <mesh material={m.aura}><ringGeometry args={[2.76, 3.46, 96]} /></mesh>
    <group ref={ring}>{Array.from({ length: EYES }, (_, i) => <mesh key={i}><planeGeometry args={[1.36, 0.85]} /><meshBasicMaterial map={art.tex} transparent toneMapped={false} side={DoubleSide} /></mesh>)}</group>
  </group>
}
