/**
 * PV の撮影のときだけ読む、戦う 4 人（?cast を付けて開く。src/dev.tsx が読む）。本番には入らない。
 * 材料は node scripts/pv9/build-vrm.mjs でそろえる。使い方は window.__cast（troupe.ts の build）
 */
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { Troupe, type CastApi } from './troupe'

declare global { interface Window { __cast?: CastApi } }
/** カメラを固定して撮る時は、ゲームの計算のあと・描く前（dev.tsx の DevCameraPin は 1）に動かす */
const ORDER = new URLSearchParams(location.search).has('cam') ? 0.5 : 0

export default function Cast() {
  const scene = useThree((s) => s.scene)
  const troupe = useMemo(() => new Troupe(), [])
  useEffect(() => {
    scene.add(troupe.root); window.__cast = troupe.api
    void troupe.load()
    return () => { scene.remove(troupe.root); delete window.__cast }
  }, [scene, troupe])
  useFrame(({ camera }) => troupe.update(performance.now(), camera), ORDER)
  return null
}
