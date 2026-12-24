/**
 * 壊れた部位を、その場の形のまま割って飛ばす。shatter(部位の親, 熱の色) を呼ぶと、
 * 形を世界の座標に焼き直し、小さなかたまりごとに回りながら落ちて、2 秒ほどで消える。
 */
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { AdditiveBlending, BufferGeometry, Color, Float32BufferAttribute, Mesh, MeshStandardMaterial, Vector3, type Group, type Object3D } from 'three'
import { useStudio } from './fx'

const LIFE = 2.6
const queue: { geometry: BufferGeometry; hot: Color; at: Vector3 }[] = []
export const shatterProbe = { count: 0, verts: 0 }

export function shatter(root: Object3D, hot: string, cell = 0.95) {
  root.updateWorldMatrix(true, true)
  const pos: number[] = [], nor: number[] = [], col: number[] = [], mid: number[] = [], rnd: number[] = []
  const a = new Vector3(), n = new Vector3(), c = new Color(), sum = new Vector3(), u = new Vector3(), v3 = new Vector3()
  root.traverse((o) => {
    const m = o as Mesh
    if (!m.isMesh || !m.geometry?.getAttribute('position') || (m.material as MeshStandardMaterial).blending === AdditiveBlending) return
    const g = m.geometry, p = g.getAttribute('position'), q = g.getAttribute('normal'), k = g.getAttribute('color'), ix = g.index
    const tint = (m.material as MeshStandardMaterial).color ?? new Color('#888')
    const count = ix?.count ?? p.count
    for (let i = 0; i < count; i += 3) {
      const w: number[] = []
      for (let j = 0; j < 3; j++) {
        const v = ix ? ix.getX(i + j) : i + j
        a.fromBufferAttribute(p, v).applyMatrix4(m.matrixWorld)
        w.push(a.x, a.y, a.z)
        if (q) n.fromBufferAttribute(q, v).transformDirection(m.matrixWorld); else n.set(0, 1, 0)
        nor.push(n.x, n.y, n.z)
        if (k && (m.material as MeshStandardMaterial).vertexColors) c.fromBufferAttribute(k as never, v); else c.copy(tint)
        col.push(c.r, c.g, c.b)
      }
      pos.push(...w)
      const f = (s: number) => Math.floor((w[s] + w[s + 3] + w[s + 6]) / 3 / cell)
      const [x, y, z] = [f(0), f(1), f(2)], seed = Math.abs(Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453) % 1
      for (let j = 0; j < 3; j++) { mid.push((x + 0.5) * cell, (y + 0.5) * cell, (z + 0.5) * cell); rnd.push(seed) }
      // 裏側：かたまりの芯へ縮めた面を足し、紙ではなく厚みのある塊に見せる
      const core = [(x + 0.5) * cell, (y + 0.5) * cell, (z + 0.5) * cell]
      for (const e of [[0, 1], [1, 2], [2, 0]]) {
        const A = w.slice(e[0] * 3, e[0] * 3 + 3), B = w.slice(e[1] * 3, e[1] * 3 + 3), P = core.map((q, i) => q + (A[i] + B[i] - 2 * q) * 0.16)
        u.set(B[0] - A[0], B[1] - A[1], B[2] - A[2]); v3.set(P[0] - A[0], P[1] - A[1], P[2] - A[2]); u.cross(v3).normalize()
        for (const q of [A, B, P]) { pos.push(...q); nor.push(u.x, u.y, u.z); col.push(c.r * 0.42 + 0.02, c.g * 0.34, c.b * 0.34); mid.push(...core); rnd.push(2 + seed) }
      }
      sum.x += w[0]; sum.y += w[1]; sum.z += w[2]
    }
  })
  if (!pos.length) return
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3))
  g.setAttribute('color', new Float32BufferAttribute(col, 3))
  g.setAttribute('mid', new Float32BufferAttribute(mid, 3))
  g.setAttribute('rnd', new Float32BufferAttribute(rnd, 1))
  shatterProbe.verts = pos.length / 3
  queue.push({ geometry: g, hot: new Color(hot), at: sum.multiplyScalar(9 / pos.length) })
  if (queue.length > 6) queue.shift()!.geometry.dispose()
}

function debrisMaterial() {
  const u = { uAge: { value: 0 }, uHot: { value: new Color() }, uAt: { value: new Vector3() } }
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.1, side: 2 })
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u)
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 mid;attribute float rnd;uniform float uAge;uniform vec3 uAt;varying float vHot;
        vec3 spin(vec3 v,vec3 k,float a){return v*cos(a)+cross(k,v)*sin(a)+k*dot(k,v)*(1.-cos(a));}`)
      .replace('#include <beginnormal_vertex>', `/* 2 以上は割れ口の面 */float rn=fract(rnd);vec3 ax=normalize(vec3(rn-.5,fract(rn*7.13)-.5,fract(rn*3.71)-.5)+.001);float an=min(uAge,1.7)*(3.+6.*fract(rn*5.3));
        vec3 objectNormal=spin(normal,ax,an);`)
      .replace('#include <begin_vertex>', `
        float hold=.05+.1*fract(rn*9.7);float ag=max(0.,uAge-hold);
        vec3 dir=mid-uAt;dir=normalize(dir+vec3(0.,.35,.12)+.4*ax);
        float sp=2.6+3.6*fract(rn*2.9);
        vec3 c=mid+dir*sp*ag*(1.-.16*ag)+vec3(0.,1.6*ag-5.6*ag*ag,0.);
        c.y=c.y>.2?c.y:.2+.55*abs(sin(max(0.,ag-.9)*5.5))*exp(-2.6*max(0.,ag-.9));
        float size=(1.-smoothstep(1.2+.8*rn,2.4,uAge));
        vec3 transformed=c+spin(position-mid,ax,an)*size;
        vHot=rnd>1.5?exp(-uAge*1.3):.5*exp(-uAge*9.);`)
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uHot;varying float vHot;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=uHot*vHot*.85;')
  }
  m.customProgramCacheKey = () => 'raid-shatter'
  return { m, u }
}

export function Shatters() {
  const root = useRef<Group>(null)
  const env = useStudio()
  const slots = useMemo(() => [0, 1, 2].map(() => ({ ...debrisMaterial(), at: -1e9 })), [])
  const blank = useMemo(() => new BufferGeometry().setAttribute('position', new Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0], 3)), [])
  const { clock } = useThree()
  useEffect(() => () => slots.forEach((s) => s.m.dispose()), [slots])
  useEffect(() => { slots.forEach((s) => { s.m.envMap = env; s.m.envMapIntensity = 0.6 }) }, [env, slots])
  useFrame(() => {
    const t = clock.elapsedTime
    while (queue.length) {
      const e = queue.shift()!
      const i = slots.reduce((a, s, j) => (s.at < slots[a].at ? j : a), 0)
      const mesh = root.current!.children[i] as Mesh
      if (mesh.geometry !== blank) mesh.geometry.dispose()
      mesh.geometry = e.geometry
      slots[i].at = t
      slots[i].u.uHot.value.copy(e.hot)
      slots[i].u.uAt.value.copy(e.at)
      shatterProbe.count++
    }
    root.current!.children.forEach((m, i) => {
      const age = t - slots[i].at
      m.visible = age < LIFE
      slots[i].u.uAge.value = age
    })
  })
  return <group ref={root} name="raid-shatter">{slots.map((s, i) => <mesh key={i} geometry={blank} material={s.m} visible={false} frustumCulled={false} castShadow raycast={() => {}} />)}</group>
}
