/** ステージが変わるあいだ床下へ沈む、いつもの広場の飾り。消去（void）でも残したい物には keepVoid */
import { useFrame } from '@react-three/fiber'
import { useRef, type ReactNode } from 'react'
import type { Group } from 'three'
import { ease, span } from './fx'
import { INNER, JAIL, META } from './layout'
import type { StageNow } from './stageRules'

/** いまのステージ（Stage.tsx が毎コマ書く） */
export const stageNow: { v: StageNow; /** 本編の空中戦：床が消えて、地上の物が沈みきった割合 */ air: number } = { v: { kind: 'magma', k: 0, warn: 0, from: [0, -10] }, air: 0 }

export function Sink({ children, depth = 9, keepVoid = false }: { children: ReactNode; depth?: number; keepVoid?: boolean }) {
  const g = useRef<Group>(null)
  useFrame(() => {
    const s = stageNow.v, k = keepVoid && s.kind === 'void' ? ease(stageNow.air) : ease(span(s.k, 0.1, 0.55))
    g.current!.position.y = -depth * k
    g.current!.visible = k < 1
  })
  return <group ref={g}>{children}</group>
}

/** 本編の空中戦のあいだ、上へしまう（大板。体力と時間は手元の帯に出る） */
export function Rise({ children }: { children: ReactNode }) {
  const g = useRef<Group>(null)
  useFrame(() => { const k = ease(stageNow.air); g.current!.position.y = 26 * k * k; g.current!.visible = k < 1 })
  return <group ref={g} name="raid-board-rise">{children}</group>
}
const NEAR = { inner: [INNER.x0 - 4, INNER.x1 + 4], meta: [META.x0 - 4, META.x1 + 4], jail: [JAIL.cx - 5, JAIL.cx + 5] } as const
/** 別の層の部屋は、その層で見ている人にだけ描く（当たりと台の働きは残る）。広場の遠くに箱が見えるのを防ぐ */
export function Only({ room, children }: { room: keyof typeof NEAR; children: ReactNode }) {
  const g = useRef<Group>(null)
  useFrame(({ camera, gl }) => {
    const x = (gl.xr.isPresenting ? gl.xr.getCamera() : camera).matrixWorld.elements[12]
    g.current!.visible = x > NEAR[room][0] && x < NEAR[room][1]
  }, -101)
  return <group ref={g}>{children}</group>
}
