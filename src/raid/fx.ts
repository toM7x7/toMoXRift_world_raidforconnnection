import { useThree } from '@react-three/fiber'
import { useEffect, useState } from 'react'
import { BackSide, BoxGeometry, Color, Mesh, MeshBasicMaterial, PMREMGenerator, Scene, type Texture } from 'three'
import { raid } from './director'
import { RULES } from './rules'

/** 値のノイズ。煙・炎・光線の揺らぎに共通で使う */
export const NOISE = `
  float h21(vec2 p){vec3 q=fract(p.xyx*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
  float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+1.),f.x),f.y);}
  float fbm(vec2 p){return .55*vnoise(p)+.28*vnoise(p*2.1+7.)+.17*vnoise(p*4.3+19.);}`

/** 幕1 が終わってからの ms。幕2 の間だけ意味がある（ほかは null） */
export function turnT() {
  const { b, now } = raid
  return b.status === 'running' && b.act === 2 ? now - (b.actStartS - RULES.actGapMs) : null
}
/** 裏切りの場面の区切り（ms）。巨獣の隔離 → 受付AIの登場 → 本性 */
/** 勝ったあとの順番（ミリ秒）：鍵が胸に戻る → 目が緑に戻る → 文字と花火 */
export const WIN = { keys: 1350, said: 2150 } as const
/** 自分の画面だけの見せ方。strip＝画面の上の体力欄が出ている割合（そのあいだ大板は暗くする） */
export const focus = { strip: 0 }
export const TURN = { cage: 0, shrink: 650, gone: 1300, host: 1350, glitch: 2850, reveal: 3300, mad: 4700, end: 7200 } as const

let env: Texture | null = null
/** 陶器・金・ガラスに映す小さなスタジオ。1 回だけ焼き、会場の明るさには影響させない */
export function useStudio() {
  const gl = useThree((s) => s.gl)
  const [map, setMap] = useState<Texture | null>(env)
  useEffect(() => {
    if (env) return setMap(env)
    const scene = new Scene()
    const box = new BoxGeometry()
    const add = (color: string, k: number, p: number[], s: number[], side?: typeof BackSide) => {
      const m = new Mesh(box, new MeshBasicMaterial({ color: new Color(color).multiplyScalar(k), ...(side !== undefined && { side }) }))
      m.position.fromArray(p)
      m.scale.fromArray(s)
      scene.add(m)
    }
    add('#28406e', 0.55, [0, 0, 0], [20, 14, 20], BackSide)
    add('#ffffff', 9, [0, 6.6, 1], [9, 0.2, 5])
    add('#8fe9ff', 5, [-9.6, 1.5, 0], [0.2, 7, 6])
    add('#c79bff', 4, [9.6, 1.5, -1], [0.2, 7, 6])
    add('#fff0d8', 5, [2, 3, 9.6], [7, 3, 0.2])
    add('#0b1530', 1, [0, -6.6, 0], [18, 0.2, 18])
    const pm = new PMREMGenerator(gl)
    env = pm.fromScene(scene, 0.03).texture
    pm.dispose()
    box.dispose()
    setMap(env)
  }, [gl])
  return map
}

export const ease = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t) }
export const span = (t: number, a: number, b: number) => Math.min(1, Math.max(0, (t - a) / (b - a)))
/** 行きすぎて戻る。機械の部品が開くときに使う */
export const back = (x: number) => { const t = Math.min(1, Math.max(0, x)) - 1; return 1 + 2.2 * t * t * t + 1.2 * t * t }
