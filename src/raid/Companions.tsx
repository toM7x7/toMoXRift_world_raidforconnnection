import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Object3D, Vector3, type Group, type InstancedMesh, type Mesh } from 'three'
import { raid } from './director'
import { ALLIES, SUPPORT_SPOTS, support, type Ally } from './support'

type XY = [number, number]
type XYZ = [number, number, number]
const TAU = Math.PI * 2
const sides = [-1, 1] as const

// 色と陰影を頂点に焼く。胴・まばたき・左右の翼（盾）の4描画にまとめ、同じ翼を反転して使う。
class Sculpture {
  positions: number[] = []
  colors: number[] = []
  ink = new Color()

  vertex(p: XYZ, shade: number) {
    this.positions.push(...p)
    const { r, g, b } = this.ink
    this.colors.push(r * shade, g * shade, b * shade)
  }

  tri(a: XYZ, b: XYZ, c: XYZ, light = 1) {
    this.vertex(a, light)
    this.vertex(b, light)
    this.vertex(c, light)
  }

  oval(color: string, x: number, y: number, z: number, w: number, h: number, depth: number, tilt = 0, n = 12) {
    this.ink.set(color)
    const cos = Math.cos(tilt), sin = Math.sin(tilt), rows = Math.ceil(n / 2)
    const point = (i: number, j: number) => {
      const a = TAU * i / n, b = Math.PI * (j / rows - 0.5)
      const u = Math.cos(a) * Math.cos(b), v = Math.sin(b), d = Math.sin(a) * Math.cos(b)
      const pos: XYZ = [x + cos * w * u - sin * h * v, y + sin * w * u + cos * h * v, z + depth * d]
      return { pos, light: 0.71 + 0.24 * v + 0.18 * d - 0.1 * u }
    }
    const grid = Array.from({ length: rows + 1 }, (_, j) => Array.from({ length: n }, (_, i) => point(i, j)))
    for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) {
      const k = (i + 1) % n
      const a = grid[j][i], b = grid[j][k], c = grid[j + 1][k], d = grid[j + 1][i]
      if (j) for (const p of [a, d, b]) this.vertex(p.pos, p.light)
      if (j < rows - 1) for (const p of [b, d, c]) this.vertex(p.pos, p.light)
    }
  }

  // 凸形の外装。中央の稜を浮かせて葉と羽根の折り目も描く。
  plate(color: string, z: number, outline: XY[], depth = 0.012, peak = 0) {
    this.ink.set(color)
    const mid: XYZ = [0, 0, z + peak]
    for (const [x, y] of outline) { mid[0] += x / outline.length; mid[1] += y / outline.length }
    const back: XYZ = [mid[0], mid[1], z - depth]
    for (let i = 0; i < outline.length; i++) {
      const [x, y] = outline[i], [u, v] = outline[(i + 1) % outline.length]
      const a: XYZ = [x, y, z], b: XYZ = [u, v, z], c: XYZ = [u, v, back[2]], d: XYZ = [x, y, back[2]]
      this.tri(mid, a, b, peak ? (y + v > 2 * mid[1] ? 1.05 : 0.72) : 1)
      this.tri(a, b, c, 0.56)
      this.tri(a, c, d, 0.56)
      this.tri(back, c, d, 0.78)
    }
  }

  stripe(color: string, z: number, x: number, y: number, u: number, v: number, width: number) {
    const half = width * 0.5 / Math.hypot(u - x, v - y)
    const dx = (y - v) * half, dy = (u - x) * half
    this.plate(color, z, [[x + dx, y + dy], [u + dx, v + dy], [u - dx, v - dy], [x - dx, y - dy]])
  }

  diamond(color: string, z: number, x: number, y: number, w: number, h: number) {
    this.plate(color, z, [[x - w, y], [x, y + h], [x + w, y], [x, y - h]], 0.016, 0.01)
  }

  geometry() {
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(this.positions, 3))
    g.setAttribute('color', new Float32BufferAttribute(this.colors, 3))
    g.computeBoundingSphere()
    return g
  }
}

function faceplate(w: number, h: number, r: number): XY[] {
  return Array.from({ length: 20 }, (_, i) => {
    const corner = Math.floor(i / 5)
    const a = Math.PI / 2 * (corner + i % 5 / 4)
    return [(corner === 1 || corner === 2 ? r - w : w - r) + r * Math.cos(a),
            (corner < 2 ? h - r : r - h) + r * Math.sin(a)]
  })
}

function shell(body: Sculpture, eyes: Sculpture, wing: Sculpture) {
  body.oval('#1562ea', 0, -0.16, -0.09, 0.36, 0.34, 0.3, 0, 18)
  body.oval('#daeaff', 0, -0.32, 0.02, 0.21, 0.215, 0.205)
  body.plate('#387beb', 0.16, faceplate(0.374, 0.251, 0.152), 0.32)
  body.plate('#efffff', 0.198, faceplate(0.359, 0.232, 0.145), 0.058)
  body.plate('#61e5ff', 0.211, faceplate(0.312, 0.183, 0.108), 0.018)
  body.plate('#0b1b45', 0.22, faceplate(0.294, 0.167, 0.096))
  body.diamond('#1654c7', 0.23, 0, -0.344, 0.133, 0.132)
  body.diamond('#74fcff', 0.247, 0, -0.344, 0.069, 0.078)
  for (const s of sides) {
    body.oval('#458fff', s * 0.363, 0.012, 0, 0.07, 0.128, 0.123)
    body.oval('#316bd6', s * 0.133, -0.47, 0.002, 0.084, 0.103, 0.087, s * 0.23)
    body.stripe('#63cffe', 0, s * 0.232, 0.19, s * 0.294, 0.362, 0.034)
    body.oval('#b0ffff', s * 0.294, 0.362, 0, 0.048, 0.048, 0.048)
    body.stripe('#ffb66e', 0.227, s * 0.155, -0.06, s * 0.214, -0.06, 0.018)
    body.stripe('#abffff', 0.227, s * 0.037, -0.057, 0, -0.077, 0.014)
    eyes.oval('#7affff', s * 0.113, 0.02, 0.231, 0.034, 0.072, 0.023)
    eyes.oval('#ffffff', s * 0.113, 0.048, 0.251, 0.017, 0.023, 0.009)
  }
  wing.oval('#163e8c', 0.072, -0.026, 0, 0.105, 0.096, 0.108)
  const shield = (f: number): XY[] => [[0, 0.21], [0.172, 0.13], [0.14, -0.089], [0, -0.226], [-0.14, -0.089], [-0.172, 0.13]].map(([x, y]) => [0.177 + x * f, y * f])
  wing.plate('#daf7ff', 0.15, shield(1), 0.108)
  wing.plate('#1a66ff', 0.161, shield(0.83), 0.02, 0.045)
  wing.diamond('#87ffff', 0.216, 0.177, 0, 0.069, 0.108)
}

function mint(body: Sculpture, eyes: Sculpture, wing: Sculpture) {
  body.oval('#129768', 0, -0.208, -0.012, 0.169, 0.226, 0.15)
  body.oval('#cbff86', 0, -0.261, 0.029, 0.12, 0.152, 0.129)
  body.oval('#20cb91', 0, 0.08, -0.042, 0.301, 0.263, 0.253, 0, 18)
  body.oval('#fff7d4', 0, -0.01, 0.044, 0.252, 0.217, 0.208, 0, 18)
  body.stripe('#65d953', -0.038, 0, 0.249, -0.018, 0.416, 0.034)
  for (const s of sides) {
    body.plate(s > 0 ? '#9aff74' : '#62e779', 0,
      [[-0.018, 0.36], [s * 0.031, 0.487], [s * 0.206, 0.553], [s * 0.184, 0.427], [s * 0.107, 0.372]], 0.026, 0.05)
    body.plate(s > 0 ? '#6def74' : '#1bd58b', 0.214,
      [[0, 0.3], [s * 0.169, 0.255], [s * 0.266, 0.128], [s * 0.267, 0.052], [s * 0.077, 0.141]], 0.084, 0.04)
    body.oval('#62efa1', s * 0.165, -0.253, 0.022, 0.057, 0.12, 0.066, s * 0.98)
    body.oval('#ffe9bd', s * 0.244, -0.302, 0.045, 0.049, 0.061, 0.042)
    body.oval('#5deb85', s * 0.071, -0.41, 0.008, 0.049, 0.087, 0.06, s * 0.22)
    body.oval('#ff927f', s * 0.157, -0.056, 0.206, 0.042, 0.022, 0.014)
    body.stripe('#613f41', 0.257, 0, -0.079, s * 0.033, -0.061, 0.012)
    eyes.oval('#073846', s * 0.094, 0.01, 0.235, 0.045, 0.063, 0.024)
    eyes.oval('#26cdb5', s * 0.094, -0.022, 0.254, 0.029, 0.022, 0.012)
    eyes.oval('#fff', s * 0.094 - 0.012, 0.03, 0.258, 0.019, 0.019, 0.009)
  }
  for (let i = 0; i < 5; i++) {
    const a = TAU * i / 5
    body.oval('#fffde3', -0.16 + 0.053 * Math.sin(a), 0.16 + 0.053 * Math.cos(a), 0.263, 0.036, 0.046, 0.028, -a, 8)
  }
  body.oval('#ffbc36', -0.16, 0.16, 0.29, 0.042, 0.042, 0.028)
  wing.plate('#68efd4', 0, [[0, 0], [0.081, 0.248], [0.25, 0.384], [0.471, 0.42], [0.408, 0.187], [0.289, 0.086]], 0.032, 0.05)
  wing.plate('#bdff9b', 0.013, [[0, 0.032], [0.198, 0.062], [0.336, -0.025], [0.381, -0.191], [0.202, -0.169]], 0.03, 0.048)
  wing.stripe('#eaffe5', 0.061, 0.04, 0.026, 0.389, 0.34, 0.019)
  wing.stripe('#ebfff1', 0.065, 0.055, 0.021, 0.289, -0.116, 0.013)
}

function raika(body: Sculpture, eyes: Sculpture, wing: Sculpture) {
  body.oval('#f79114', 0, -0.113, -0.022, 0.305, 0.343, 0.274, 0, 18)
  body.oval('#fff1b9', 0, -0.214, 0.084, 0.227, 0.224, 0.202, 0, 16)
  body.oval('#ffcd32', 0, 0.023, -0.015, 0.318, 0.285, 0.271, 0, 18)
  body.plate('#ff881e', -0.01, [[-0.164, 0.197], [-0.098, 0.375], [0.111, 0.541], [0.059, 0.195]], 0.07, 0.068)
  body.plate('#ffe74c', 0.074, [[-0.09, 0.204], [0.019, 0.349], [0.26, 0.421], [0.133, 0.214]], 0.075, 0.044)
  for (const s of sides) {
    body.plate('#273361', 0.152, [[s * 0.073, 0.085], [s * 0.39, 0.226], [s * 0.283, 0], [s * 0.104, -0.065]], 0.125)
    body.oval('#fff8da', s * 0.111, -0.027, 0.205, 0.143, 0.135, 0.093, s * 0.21)
    eyes.oval('#261944', s * 0.116, 0.013, 0.292, 0.051, 0.065, 0.025)
    eyes.oval('#e58525', s * 0.116, -0.016, 0.311, 0.029, 0.028, 0.012)
    eyes.oval('#fff', s * 0.116 - 0.014, 0.036, 0.314, 0.019, 0.019, 0.01)
    body.stripe('#ff9151', 0.287, s * 0.162, -0.054, s * 0.208, -0.052, 0.018)
    body.oval('#ff8f28', s * 0.106, -0.427, 0.074, 0.067, 0.06, 0.096, s * 0.1)
    body.plate('#343370', 0.292, [[0, -0.288], [s * 0.162, -0.133], [s * 0.118, -0.238]], 0.026, 0.015)
    body.plate('#ec7218', -0.185, [[0, -0.136], [s * 0.135, -0.25], [s * 0.217, -0.541], [s * 0.025, -0.352]], 0.064, 0.044)
  }
  body.plate('#e16019', 0.306, [[-0.081, -0.058], [0.081, -0.058], [0, -0.145]], 0.032, 0.06)
  body.plate('#ffa225', 0.312, [[-0.09, -0.056], [0, 0.003], [0.09, -0.056], [0, -0.088]], 0.038, 0.081)
  body.diamond('#ffb70e', 0.305, 0, -0.24, 0.056, 0.085)
  // 三列の風切羽と、翼を横切る稲妻模様
  for (let j = 0; j < 3; j++) {
    const x = 0.54 - j * 0.074, y = 0.364 - j * 0.19, z = j * 0.044
    wing.plate('#282d6b', z, [[0, 0], [0.12, y * 0.63], [x, y], [x - 0.1, y - 0.196], [0.057, -0.17]], 0.067)
    wing.plate(j === 2 ? '#ff9722' : '#ffcc21', z + 0.009,
      [[0, 0.023], [0.132, y * 0.65], [x - 0.092, y - 0.051], [x - 0.155, y - 0.188], [0.035, -0.152]], 0.016, 0.026)
  }
  wing.oval('#ffe756', 0.098, 0, 0.104, 0.156, 0.114, 0.053, 0.4)
  wing.stripe('#fffde2', 0.152, 0.109, 0.052, 0.217, -0.037, 0.031)
  wing.stripe('#fffde2', 0.153, 0.216, -0.039, 0.4, 0.175, 0.032)
}

function supportGlyph(id: Ally) {
  const g = new Sculpture()
  if (id === 'shell') {
    const border: XY[] = [[0, 0.243], [0.155, 0.158], [0.14, -0.068], [0, -0.212], [-0.14, -0.068], [-0.155, 0.158]]
    border.forEach(([x, y], i) => {
      const [a, b] = border[(i + 1) % border.length]
      g.stripe('#6eefff', 0, x, y, a, b, 0.021)
    })
    g.diamond('#2f92ff', 0, 0, 0.016, 0.085, 0.142)
    g.diamond('#edffff', 0.014, 0, 0.016, 0.036, 0.073)
  } else if (id === 'mint') {
    g.stripe('#a6ff7b', 0, 0, -0.119, 0, 0.119, 0.087)
    g.stripe('#f0ffee', 0.008, -0.119, 0, 0.119, 0, 0.087)
    g.plate('#58ffb4', 0.014, [[0.079, 0.064], [0.114, 0.165], [0.22, 0.186], [0.182, 0.09]], 0.016, 0.023)
  } else {
    g.plate('#fff7ae', 0, [[0.067, 0.283], [-0.129, -0.038], [-0.023, -0.011]], 0.035)
    g.plate('#ffb421', 0.009, [[-0.129, -0.038], [0.118, 0.025], [0.107, 0.083], [-0.089, 0.031]], 0.034)
    g.plate('#fff46a', 0.016, [[0.107, 0.083], [-0.082, -0.246], [0, 0.028]], 0.036)
    g.diamond('#ffffcc', 0.05, 0.131, 0.194, 0.03, 0.061)
  }
  return g.geometry()
}

export function build(id: Ally) {
  const body = new Sculpture(), eyes = new Sculpture(), wing = new Sculpture()
  const model = { shell, mint, raika }[id]
  model(body, eyes, wing)
  return { body: body.geometry(), eyes: eyes.geometry(), wing: wing.geometry(), fx: supportGlyph(id) }
}

export const traits = {
  shell: { size: 1.04, shoulder: [0.266, -0.182, 0.038], phase: 0, particles: 7 },
  mint: { size: 0.86, shoulder: [0.134, -0.126, -0.064], phase: 2.64, particles: 11 },
  raika: { size: 1, shoulder: [0.235, -0.078, -0.016], phase: 4.92, particles: 8 },
} satisfies Record<Ally, { size: number; shoulder: XYZ; phase: number; particles: number }>

function Companion({ id }: { id: Ally }) {
  const anchor = useRef<Group>(null), rig = useRef<Group>(null), eyes = useRef<Mesh>(null)
  const left = useRef<Group>(null), right = useRef<Group>(null), fx = useRef<InstancedMesh>(null)
  const parts = useMemo(() => build(id), [id])
  useEffect(() => () => Object.values(parts).forEach(g => g.dispose()), [parts])
  const { size, shoulder, phase, particles } = traits[id]
  const state = useMemo(() => ({ camera: new Vector3(), particle: new Object3D(), end: 0, start: 0, lift: 0, yaw: 0 }), [])
  useFrame(({ camera }, delta) => {
    const base = anchor.current!, pet = rig.current!, field = fx.current!
    base.visible = raid.b.status === 'running'
    if (!base.visible) return

    // 支援は足元判定の結果だけを読む。カメラは向きと、体が顔に重ならないための退避にのみ使う。
    const now = raid.now, t = now * 0.001 + phase
    const view = base.worldToLocal(camera.getWorldPosition(state.camera))
    const dist = Math.hypot(view.x, view.z)
    const ease = 1 - Math.exp(-delta * 8)
    state.lift += (Math.max(0, Math.min(1, (2 - dist) / 1.15)) - state.lift) * ease
    const dir = Math.atan2(view.x, view.z)
    state.yaw += Math.atan2(Math.sin(dir - state.yaw), Math.cos(dir - state.yaw)) * ease
    const active = support.active === id && now < support.until
    if (active && state.end !== support.until) {
      state.end = support.until
      state.start = now
    }
    const age = Math.max(0, (now - state.start) * 0.001)
    const boost = active ? Math.min(1, 0.33 + age * 4, (state.end - now) / 220) : 0
    const wave = Math.sin(t * (id === 'shell' ? 2.12 : 3.1))
    const bob = (id === 'shell' ? 0.045 : 0.072) * wave
    const lift = state.lift
    pet.position.set(0.048 * Math.sin(t * 1.2), 1.55 + bob + lift * 0.93 + boost * 0.13, -lift * 0.33)
    pet.rotation.set(
      Math.sin(t * 2.3) * 0.042 + lift * 0.26 + boost * 0.18 * Math.sin(age * 9) * Math.exp(-age * 2),
      state.yaw + Math.sin(t * 1.65) * 0.115, Math.sin(t * 1.41) * 0.066, 'YXZ',
    )
    const blink = (t * 0.266) % 1
    eyes.current!.scale.y = Math.min(1, 0.065 + Math.abs(blink - 0.5) * 37)
    for (const s of sides) {
      const arm = s < 0 ? left.current! : right.current!
      if (id === 'shell') {
        arm.rotation.set(-0.16 * boost, -s * (0.29 + wave * 0.14 - boost * 0.22), s * (0.057 * wave + boost * 0.72), 'YXZ')
      } else if (id === 'mint') {
        arm.rotation.set(-0.14, s * (0.5 + (0.38 + 0.15 * boost) * Math.sin(t * 13.4)), s * (0.13 * wave + 0.12 * boost), 'YXZ')
      } else {
        arm.rotation.set(-0.12, s * (0.24 - 0.14 * wave), s * (-0.2 + boost * 0.35 + (0.36 + boost * 0.2) * Math.sin(t * 7.8)), 'YXZ')
      }
    }

    field.visible = active
    if (!active) return
    const temp = state.particle
    for (let i = 0; i < particles; i++) {
      const u = (age * (id === 'mint' ? 0.85 : 1.42) + i * 0.618) % 1
      const a = TAU * i / particles + age * (id === 'shell' ? 0.72 : 1.38)
      const h = id === 'shell' ? 1.03 + Math.sin(2 * a + age * 3) * 0.099
        : id === 'mint' ? 0.28 + u * 1.74 : 0.39 + (1 - u) * 1.52
      const r = id === 'shell' ? 0.91 : 0.82 + 0.23 * Math.sin(i * 3.21 + u * 2.5)
      const scale = id === 'shell' ? 0.89 : Math.sin(Math.PI * u)
      temp.position.set(Math.sin(a) * r, h + 0.39 * lift, Math.cos(a) * r)
      temp.rotation.set(0, state.yaw, id === 'shell' ? 0 : 0.42 * Math.cos(a), 'YXZ')
      temp.scale.setScalar(scale * boost)
      temp.updateMatrix()
      field.setMatrixAt(i, temp.matrix)
    }
    field.instanceMatrix.needsUpdate = true
  })
  const paint = <meshBasicMaterial vertexColors side={DoubleSide} toneMapped={false} />
  return <group name={`ally-${id}`} ref={anchor} position={SUPPORT_SPOTS[id]} visible={false}>
    <group ref={rig} scale={size}>
      <mesh geometry={parts.body}>{paint}</mesh>
      <mesh ref={eyes} geometry={parts.eyes}>{paint}</mesh>
      {sides.map(s => <group key={s} ref={s < 0 ? left : right} position={[s * shoulder[0], shoulder[1], shoulder[2]]}>
        <mesh geometry={parts.wing} scale-x={s}>{paint}</mesh>
      </group>)}
    </group>
    <instancedMesh ref={fx} args={[parts.fx, undefined, particles]} visible={false} frustumCulled={false}>
      {paint}
    </instancedMesh>
  </group>
}

export function Companions() {
  return <>{ALLIES.map(id => <Companion key={id} id={id} />)}</>
}
