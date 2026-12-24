/** 技や花火を初めて出す瞬間に止まらないよう、隠れている物の描画プログラムもロビーにいる間に組み立てておく */
import { useFrame, useThree } from '@react-three/fiber'
import { useRef } from 'react'

export const warmProbe = { at: 0, ms: 0 }
export function Warm() {
  const { gl, scene, camera } = useThree()
  const s = useRef({ t: 0, done: 0 })
  useFrame((_, dt) => {
    const w = s.current
    if (w.done >= 3) return
    w.t += dt
    // 1 回目は巨獣の読み込みを待たない（変わる床の模様は、組み立てに 7 秒ほどかかる）。2 回目は巨獣が来たあと、3 回目は念のため
    if (w.done === 0 ? w.t < 2.5 : w.done === 1 ? !scene.getObjectByName('raid-magma-beast') : w.t < 9) return
    w.done++
    const t0 = performance.now()
    // compileAsync は、待つ間に材質が片づくと例外になる。頼むだけなら compile で足り、組み立ては裏で進む
    gl.compile(scene, camera)
    warmProbe.at = performance.now(); warmProbe.ms = warmProbe.at - t0
  })
  return null
}
