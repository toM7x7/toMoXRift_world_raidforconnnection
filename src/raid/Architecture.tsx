import type { Pen2D } from './text'
import { useLayoutEffect, useMemo, useRef, useEffect } from 'react'
import { Color, Object3D, type InstancedMesh, type Texture } from 'three'
import { makeCanvas, FONT } from './text'

export type Point = [number, number, number]
export type Block = [x: number, y: number, z: number, w: number, h: number, d: number, color: string, rz?: number, ry?: number, rx?: number]
export type Paint = (g: Pen2D, w: number, h: number) => void

/** 動かない外装・灯具をまとめて描く。座標は全て親のローカル空間。 */
export function Blocks({ parts, lit = false }: { parts: Block[]; lit?: boolean }) {
  const ref = useRef<InstancedMesh>(null)
  useLayoutEffect(() => {
    const o = new Object3D(), m = ref.current!
    const color = new Color()
    parts.forEach(([x,y,z,w,h,d,c,rz=0,ry=0,rx=0],i) => {
      o.position.set(x,y,z)
      o.scale.set(w,h,d)
      o.rotation.set(rx,ry,rz,'YXZ')
      o.updateMatrix()
      m.setMatrixAt(i,o.matrix)
      m.setColorAt(i,color.set(c))
    })
    m.instanceMatrix.needsUpdate = true
    if (m.instanceColor) m.instanceColor.needsUpdate = true
    m.computeBoundingSphere()
  }, [parts])
  return <instancedMesh ref={ref} args={[undefined,undefined,parts.length]}>
    <boxGeometry/>
    {lit ? <meshStandardMaterial roughness={0.55} metalness={0.18}/> : <meshBasicMaterial toneMapped={false}/>}
  </instancedMesh>
}

export function useArtwork(paint: Paint, w=1024, h=512): Texture {
  const tex = useMemo(() => {
    const cv = makeCanvas(w,h)
    paint(cv.g, w, h)
    return cv.tex
  }, [paint,w,h])
  useEffect(() => () => tex.dispose(), [tex])
  return tex
}

export function Sign({ at, size, yaw=0, map }: { at: Point; size: [number,number]; yaw?: number; map: Texture }) {
  return <mesh position={at} rotation-y={yaw}>
    <planeGeometry args={size}/>
    <meshBasicMaterial map={map} toneMapped={false}/>
  </mesh>
}

export function type(g: Pen2D, s: string, x: number, y: number, px: number, col: string, align: CanvasTextAlign='center', width=2048) {
  g.textAlign = align
  g.textBaseline = 'middle'
  g.font = '900 '+px+'px "Arial Black", Arial, '+FONT
  g.fillStyle = col
  g.fillText(s,x,y,width)
}

/** ログイン受付AI。案内時の半月目が侵入検知でひとつの瞳に変わる。 */
export function face(g: Pen2D, x: number, y: number, size: number, hostile=false) {
  g.save()
  g.translate(x,y)
  g.scale(size/100,size/100)
  g.lineCap='round'
  g.beginPath()
  g.roundRect(-50,-38,100,76,26)
  g.fillStyle=hostile?'#ff644c':'#80ffe5'
  g.fill()
  g.beginPath()
  g.roundRect(-43,-27,86,54,18)
  g.fillStyle='#081121'
  g.fill()
  if (hostile) {
    g.fillStyle='#ff593b'
    g.beginPath(); g.moveTo(-38,-9); g.lineTo(0,-16); g.lineTo(38,-9); g.lineTo(0,19); g.fill()
    g.fillStyle='#fff6c6'; g.fillRect(-4,-13,8,24)
  } else for(const dx of [-18,18]) {
    g.beginPath(); g.arc(dx,2,8,Math.PI,Math.PI*2); g.strokeStyle='#80ffe5'; g.lineWidth=5; g.stroke()
  }
  g.restore()
}

export function rng(seed: number) {
  let s = seed
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296)
}
