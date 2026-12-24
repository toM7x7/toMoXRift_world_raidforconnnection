/**
 * 権限カードに宿る6つの魔法装備。ロビーと発動時に同じ立体を使う。
 * 見た目だけを担当。攻撃対象・回復対象・当たり判定は combat.tsx が決める。
 */
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import {
  AdditiveBlending, BoxGeometry, BufferGeometry, Color, CylinderGeometry,
  DataTexture, DoubleSide, DynamicDrawUsage, Float32BufferAttribute, InstancedMesh, LinearFilter,
  Mesh, Object3D, OctahedronGeometry, Quaternion, SphereGeometry,
  TorusGeometry, Vector3, type Group, type Sprite,
} from 'three'
import { combatProbe, targets } from './combat'
import { CARD_IDS, type CardId } from './content'
import { raid } from './director'
import { cardDesk, CARD_YAW } from './layout'
import { isDown, locked, me } from './player'
import { TOUCH } from './attackInput'
import { screenOf } from './screen'

export const RELIC_NAMES: Record<CardId, string> = {
  defense: '星環の盾', exec: '紅蓮の双刃', remote: '流星の弓',
  monitor: '解析の魔眼', repair: '若葉の杖', user: '光のキューブ',
}

const PI = Math.PI, TAU = PI * 2
const gold = '#ffc465', ice = '#f3ffff', ink = '#201b41'
export const colors: Record<CardId, string> = {
  defense: '#3899ff', exec: '#ff3919', remote: '#ffab22',
  monitor: '#1affda', repair: '#68f952', user: '#af77ff',
}
export const light: Record<CardId, string> = {
  defense: '#8cf4ff', exec: '#ffac24', remote: '#fff18a',
  monitor: '#82eaff', repair: '#a2ffe7', user: '#93eeff',
}
const sides = [-1, 1]
const noHit = () => {}
type XYZ = [number, number, number]

/** 各面に陰影を焼き込み、装飾・宝石・外殻を1個の頂点色付きメッシュにまとめる。 */
export function sculpt(card: CardId) {
  const xyz: number[] = [], rgb: number[] = []
  const col = new Color(), a = new Vector3(), b = new Vector3(), c = new Vector3()
  const sun = new Vector3(-0.45, 0.75, 0.49).normalize()
  function part(source: BufferGeometry, tint: string) {
    const pos = source.getAttribute('position'), idx = source.index
    col.set(tint)
    for (let i = 0; i < (idx?.count ?? pos.count); i += 3) {
      const ia = idx ? idx.getX(i) : i, ib = idx ? idx.getX(i + 1) : i + 1, ic = idx ? idx.getX(i + 2) : i + 2
      a.fromBufferAttribute(pos, ia)
      b.fromBufferAttribute(pos, ib)
      c.fromBufferAttribute(pos, ic)
      xyz.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z)
      const n = b.sub(a).cross(c.sub(a)).normalize().dot(sun)
      const k = 0.83 + 0.51 * n
      for (let j = 0; j < 3; j++) rgb.push(col.r * k, col.g * k, col.b * k)
    }
    source.dispose()
  }
  const gem = (x: number, y: number, z: number, rx: number, ry: number, tint: string, tilt = 0, rz = 0.06) =>
    part(new OctahedronGeometry().scale(rx, ry, rz).rotateZ(tilt).translate(x, y, z), tint)
  const ring = (x: number, y: number, z: number, r: number, t: number, tint: string, tilt = 0, cant = 0) =>
    part(new TorusGeometry(r, t, 5, 36).rotateX(tilt).rotateZ(cant).translate(x, y, z), tint)
  function stem(from: XYZ, to: XYZ, r: number, tint: string, tip = r) {
    const u = new Vector3(...from), v = new Vector3(...to)
    const mid = u.clone().lerp(v, 0.5)
    const axis = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), v.clone().sub(u).normalize())
    part(new CylinderGeometry(tip, r, u.distanceTo(v), 6).applyQuaternion(axis).translate(mid.x, mid.y, mid.z), tint)
  }
  function star(x: number, y: number, z: number, size: number) {
    gem(x, y, z, 0.29 * size, size, ice, 0, size * 0.25)
    gem(x, y, z, 0.26 * size, 0.85 * size, gold, PI / 2, size * 0.27)
  }
  const base = colors[card], lit = light[card]
  if (card === 'defense') {
    // 一対の翼を持つ星。前面の星と背面の黄道を傾けて重ねる。
    ring(0, 0, -0.04, 0.414, 0.029, gold)
    ring(0, -0.012, 0.005, 0.502, 0.014, lit, 1.07, 0.39)
    gem(0, -0.03, 0.01, 0.35, 0.5, '#1d429c', 0, 0.15)
    gem(0, -0.03, 0.08, 0.293, 0.441, base, 0, 0.13)
    for (const side of sides) {
      stem([side * 0.322, 0.025, 0.093], [0, -0.495, 0.054], 0.038, gold, 0.012)
      for (let j = 0; j < 3; j++) {
        gem(side * (0.255 + j * 0.037), 0.24 - j * 0.089, 0.115, 0.059, 0.218 - 0.032 * j,
          j === 1 ? lit : ice, -side * 0.91)
      }
    }
    star(0, 0.024, 0.205, 0.29)
    gem(0, 0.024, 0.255, 0.092, 0.125, '#0066eb')
  } else if (card === 'exec') {
    // 双子の火精。宙に浮く多数の赤い結晶が逆向きに弧を描く。
    for (const s of sides) {
      gem(s * 0.108, -0.305, 0, 0.05, 0.192, '#7e143a', -s * 0.34)
      gem(s * 0.113, -0.285, 0.054, 0.018, 0.149, gold, -s * 0.34)
      gem(s * 0.142, -0.148, 0.047, 0.046, 0.174, gold, s * 1.18)
      gem(s * 0.236, 0.151, 0, 0.119, 0.361, '#c31738', -s * 0.295)
      gem(s * 0.246, 0.173, 0.075, 0.077, 0.329, base, -s * 0.295)
      gem(s * 0.204, 0.115, 0.13, 0.029, 0.263, lit, -s * 0.295)
      gem(s * 0.362, 0.128, 0.036, 0.043, 0.19, '#ff6323', -s * 0.62)
      gem(s * 0.137, -0.15, 0.134, 0.06, 0.085, ice)
      gem(s * 0.09, 0.23, 0, 0.026, 0.114, gold, s * 0.2)
    }
    star(0, -0.47, 0, 0.072)
  } else if (card === 'remote') {
    // 彗星の翼と、宙に浮く星の弦。
    for (const s of sides) {
      stem([-0.205, 0, 0], [-0.109, s * 0.242, 0], 0.057, '#ef731e', 0.071)
      stem([-0.109, s * 0.242, 0], [0.195, s * 0.48, 0], 0.07, gold, 0.014)
      stem([0.195, s * 0.48, 0], [0.29, 0, 0], 0.013, lit)
      gem(-0.174, s * 0.16, 0.047, 0.036, 0.138, ice, -s * 0.4)
      for (let j = 0; j < 3; j++) {
        gem(-0.14 - j * 0.073, s * (0.344 - j * 0.057), 0, 0.05, 0.158 - j * 0.022,
          j === 1 ? base : lit, s * 0.68)
      }
      star(0.195, s * 0.48, 0, 0.066)
    }
    gem(0.063, 0, 0, 0.389, 0.021, '#fff8c7')
    star(-0.205, 0, 0.088, 0.157)
    gem(0.066, 0, 0.047, 0.089, 0.14, '#ffa024')
    star(0.375, 0, 0.072, 0.099)
  } else if (card === 'monitor') {
    ring(0, 0, -0.08, 0.354, 0.018, gold)
    ring(0, 0, -0.07, 0.45, 0.023, base, 0.19)
    for (const s of sides) {
      for (let i = -1; i <= 1; i++) gem(i * 0.165, s * (0.38 - 0.04 * Math.abs(i)), 0, 0.033, 0.131, lit, -s * i * 0.43)
    }
    gem(0, 0, 0, 0.562, 0.261, '#166581', 0, 0.11)
    gem(0, 0, 0.048, 0.462, 0.218, ice, 0, 0.115)
    part(new SphereGeometry(0.169, 16, 10).translate(0, 0, 0.104), ink)
    ring(0, 0, 0.201, 0.136, 0.019, base)
    gem(0, 0, 0.25, 0.046, 0.128, lit)
    star(-0.066, 0.07, 0.276, 0.043)
  } else if (card === 'repair') {
    stem([-0.172, -0.47, 0], [0.04, 0.156, 0], 0.022, '#c07934', 0.048)
    stem([-0.143, -0.442, 0.023], [0.065, 0.156, 0.023], 0.01, gold)
    for (const s of sides) {
      gem(0.045 + 0.145 * s, 0.236, 0, 0.098, 0.226, s > 0 ? base : '#1bc179', -s * 0.956)
      gem(0.045 + 0.145 * s, 0.236, 0.09, 0.015, 0.194, lit, -s * 0.956)
      gem(-0.055 + s * 0.09, -0.062, 0, 0.045, 0.135, base, -s * 0.91)
    }
    gem(0.094, 0.365, 0, 0.073, 0.17, '#b4ff82', -0.235)
    ring(0.051, 0.172, 0.057, 0.154, 0.026, gold)
    star(0.051, 0.172, 0.129, 0.135)
    star(-0.172, -0.47, 0, 0.065)
  } else {
    // 分割キューブ。中央の光が8つの外装の隙間からも見える。
    const rotate = (geo: BufferGeometry) => geo.rotateY(0.63).rotateX(0.51)
    part(rotate(new BoxGeometry(0.425, 0.425, 0.425)), ice)
    for (const x of sides) for (const y of sides) for (const z of sides) {
      part(rotate(new BoxGeometry(0.245, 0.245, 0.245).translate(x * 0.154, y * 0.154, z * 0.154)), y > 0 ? lit : base)
      part(rotate(new OctahedronGeometry(0.056).translate(x * 0.309, y * 0.309, z * 0.309)), ice)
    }
    ring(0, 0, 0, 0.538, 0.013, gold, 1.26, -0.47)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(xyz, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(rgb, 3))
  return geometry
}

/** 加算発光の柔らかいにじみ。全装備・発動・着弾で同じ一枚を共有。 */
export function glowMap() {
  const n = 64, data = new Uint8Array(n * n * 4)
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const d = Math.hypot(x + 0.5 - n / 2, y + 0.5 - n / 2) * 2 / n
    data.set([255, 255, 255, 255 * Math.pow(Math.max(0, 1 - d), 2.25)], 4 * (x + y * n))
  }
  const texture = new DataTexture(data, n, n)
  texture.minFilter = texture.magFilter = LinearFilter
  texture.needsUpdate = true
  return texture
}

/**
 * 発動時だけ更新する2種類の破片。軌跡の短い区間も同じインスタンスにまとめる。
 * 原点は着弾点、+Z はカメラ側。飛び道具ごとに手元からの経路と着弾の形を変える。
 */
class Sparks {
  private readonly o = new Object3D()
  private readonly color = new Color()
  private readonly direction = new Vector3()
  private readonly axis = new Vector3(1, 0, 0)
  private readonly head = new Vector3()
  private readonly tail = new Vector3()
  private crystals!: InstancedMesh
  private blocks!: InstancedMesh

  private stamp(mesh: InstancedMesh, tint: string) {
    const i = mesh.count++
    this.o.updateMatrix()
    mesh.setMatrixAt(i, this.o.matrix)
    mesh.setColorAt(i, this.color.set(tint))
  }
  private shard(x: number, y: number, z: number, w: number, h: number, tilt: number, tint: string, square = false) {
    this.o.position.set(x, y, z)
    this.o.rotation.set(0, 0, tilt)
    this.o.scale.set(w, h, Math.min(w, h))
    this.stamp(square ? this.blocks : this.crystals, tint)
  }
  private line(a: Vector3, b: Vector3, width: number, tint: string) {
    const length = this.direction.subVectors(b, a).length()
    if (length < 0.0001) return
    this.o.position.copy(a).lerp(b, 0.5)
    this.o.quaternion.setFromUnitVectors(this.axis, this.direction.normalize())
    this.o.scale.set(length * 1.15, width, width)
    this.stamp(this.blocks, tint)
  }
  draw(crystals: InstancedMesh, blocks: InstancedMesh, card: CardId, from: Vector3, t: number, healing: boolean) {
    this.crystals = crystals
    this.blocks = blocks
    crystals.count = blocks.count = 0
    const base = colors[card], bright = light[card]
    const rate = card === 'exec' ? 2.45 : card === 'repair' ? 1.42 : 1.85
    const cycle = t * rate, a = this.head, b = this.tail
    const streams = card === 'remote' ? 3 : card === 'user' ? 1 : 2
    for (let i = 0; i < streams; i++) {
      const side = i % 2 === 0 ? 1 : -1
      const progress = (cycle + i * (card === 'remote' ? 0.14 : 0.5)) % 1
      // 一続きの線にせず、軌跡は経路の先端25%だけに残す。
      for (let j = 0; j <= 9; j++) {
        const p = Math.max(0, progress - j * 0.028), arch = Math.sin(p * PI)
        if (card === 'remote') a.set((i - 1) * 0.59, 0.65 - i * 0.12, 0)
        else if (card === 'exec') a.set(side * 0.52, 0.17 * side, 0)
        else a.set(side * 0.32 * Math.cos(p * TAU), side * 0.32 * Math.sin(p * TAU), 0)
        a.multiplyScalar(arch).addScaledVector(from, 1 - p)
        // 近くで大きくなりすぎないよう、飛翔に従って光粒を育てる。
        const size = (0.015 + p * 0.073) * (1 - j * 0.085)
        if (j === 0) {
          this.shard(a.x, a.y, a.z, size, size * 1.6, cycle, ice, card === 'user')
          this.shard(a.x, a.y, a.z, size * 1.7, size * 0.3, cycle, bright)
        } else if (card === 'user' || card === 'monitor') {
          if (j % 2) this.shard(a.x, a.y, a.z, size * 1.5, size, cycle + p, j === 1 ? bright : base, true)
        } else {
          this.line(a, b, size * (card === 'exec' ? 1.1 : 0.58), j < 4 ? bright : base)
        }
        if (p === 0) break
        b.copy(a)
      }
    }

    const pulse = cycle % 1
    if (card === 'exec') {
      // 交差する二つの三日月。光の芯と赤い残光を別の幅で描く。
      for (const sign of sides) {
        const stage = (cycle + (sign > 0 ? 0 : 0.5)) % 1
        for (let j = 0; j <= 22; j++) {
          const u = j / 22
          const x = u * 2 - 1 + (stage - 0.5) * 0.7
          a.set(sign * x * 1.15, x + 0.36 * x * x - 0.19, 0.061 * sign)
          if (j) {
            const w = Math.sin((u - 0.022) * PI) * (1 - stage * 0.88)
            this.line(a, b, w * 0.23, base)
            this.line(a, b, w * 0.093, j > 16 ? ice : bright)
          }
          b.copy(a)
        }
      }
    } else if (card === 'defense') {
      for (let i = 0; i < 6; i++) {
        const heading = i * TAU / 6 + t * 0.22
        const radius = 0.385 + pulse * 0.32
        const x = radius * Math.cos(heading), y = radius * Math.sin(heading)
        for (let j = 0; j <= 6; j++) {
          const angle = j * TAU / 6 + PI / 6 + t * 0.22
          a.set(x + 0.21 * Math.cos(angle), y + 0.21 * Math.sin(angle), 0.09 * Math.cos(angle))
          if (j) this.line(a, b, 0.036 * (1 - 0.66 * pulse), j % 2 ? bright : base)
          b.copy(a)
        }
      }
    } else if (card === 'monitor') {
      for (let i = 0; i < 11; i++) {
        const x = (i - 5) * 0.155
        this.shard(x, 0.7 - pulse * 1.4, 0.01, 0.124, 0.044, 0, ice, true)
        this.shard(x, 0.79 - pulse * 1.4, 0, 0.092, 0.023, 0, base, true)
      }
    } else if (card === 'repair') {
      for (let j = 0; j < 9; j++) {
        const angle = TAU * j / 9 + t
        const f = (cycle + j * 0.618) % 1
        const size = Math.sin(f * PI) * 0.158
        const x = Math.cos(angle) * (0.41 + f * 0.32)
        if (healing && j % 2 === 0) {
          const y = f * 1.4 - 0.66
          this.shard(x, y, 0.05, size * 1.33, size * 0.39, 0, ice, true)
          this.shard(x, y, 0.05, size * 0.39, size * 1.33, 0, bright, true)
        } else {
          this.shard(x, Math.sin(angle) * (0.41 + f * 0.32), 0.08, size * 0.43, size, angle - PI / 2, base)
        }
      }
    }
    // 着弾で放射状に散る星屑。一般権限は立方体、流星は長い金色の尾。
    for (let i = 0; i < 28; i++) {
      const angle = i * 2.39996 + t * 0.14, p = (cycle * 0.84 + i * 0.38197) % 1
      const r = 0.12 + (0.62 + (i % 5) * 0.138) * (1 - (1 - p) ** 2)
      const h = 0.009 + 0.092 * (1 - p)
      const x = Math.cos(angle) * r, y = Math.sin(angle) * r - p * p * 0.18, z = p * 0.32
      const tint = i % 4 === 0 ? ice : i % 3 === 0 ? bright : base
      if (card === 'user') this.shard(x, y, z, h * 1.5, h * 1.5, t + angle, tint, true)
      else this.shard(x, y, z, h * 0.26, h * (card === 'remote' ? 2.5 : 1.16), angle - PI / 2, tint)
      if (card === 'remote' && i % 4 === 0) this.shard(x, y, z, h, h * 0.19, angle - PI / 2, bright)
    }
    for (const mesh of [crystals, blocks]) {
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    }
  }
}

export function Relics() {
  const models = useMemo(() => Object.fromEntries(CARD_IDS.map((id) => [id, sculpt(id)])) as Record<CardId, BufferGeometry>, [])
  const map = useMemo(glowMap, [])
  useEffect(() => () => {
    for (const id of CARD_IDS) models[id].dispose()
    map.dispose()
  }, [map, models])
  const showcase = useRef<Group>(null)
  const cast = useRef<Group>(null), hand = useRef<Group>(null), equipped = useRef<Mesh>(null)
  const aura = useRef<Sprite>(null), impact = useRef<Sprite>(null), flight = useRef<Group>(null)
  const sparks = useMemo(() => new Sparks(), [])
  const crystals = useRef<InstancedMesh>(null), blocks = useRef<InstancedMesh>(null)
  const scratch = useMemo(() => ({
    eye: new Vector3(), q: new Quaternion(), inverse: new Quaternion(), end: new Vector3(),
    diff: new Vector3(), handPos: new Vector3(), from: new Vector3(),
  }), [])
  useEffect(() => {
    for (const mesh of [crystals.current, blocks.current]) mesh?.instanceMatrix.setUsage(DynamicDrawUsage)
  }, [])

  useFrame(({ gl, camera, clock, size: view }) => {
    const t = clock.elapsedTime
    const cam = gl.xr.isPresenting ? gl.xr.getCamera() : camera
    const { eye, q, inverse, end, diff, handPos, from } = scratch
    cam.getWorldPosition(eye)
    const gallery = showcase.current!
    gallery.visible = eye.z > 12 && Math.abs(eye.x) < 15
    if (gallery.visible) {
      for (let i = 0; i < CARD_IDS.length; i++) {
        const item = gallery.children[i], sway = t * 1.6 + i * 1.37
        item.position.y = 1.37 + 0.024 * Math.sin(sway)
        const towards = Math.atan2(eye.x - item.position.x, Math.max(0.5, eye.z - item.position.z))
        item.rotation.set(0.055 * Math.cos(sway), 0.6 * towards + 0.28 * Math.sin(sway * 0.61), 0.033 * Math.cos(sway))
        item.scale.setScalar(me.card === CARD_IDS[i] ? 0.475 : 0.435)
      }
    }

    const root = cast.current!
    root.visible = false
    if (!raid.member || raid.b.status !== 'running' || !raid.myRoom || raid.now < raid.b.actStartS || isDown() || locked()) return
    const card = me.card
    const friend = card === 'repair' && combatProbe.healing
      ? raid.present.find((p) => p.id === combatProbe.healing && p.room === raid.myRoom) : undefined
    const target = combatProbe.attacking && targets.get(combatProbe.attacking)
    if (friend) end.set(friend.x, friend.y + 1.2, friend.z)
    else if (target && target.room === raid.myRoom) end.copy(target.pos)
    else return

    cam.getWorldQuaternion(q)
    inverse.copy(q).invert()
    diff.subVectors(end, eye).applyQuaternion(inverse)
    // 連撃中に振り返っても視界を横切らない。近すぎる相手への光は抑える。
    if (diff.z > -0.72 || Math.abs(diff.x) > -diff.z * 1.18 || Math.abs(diff.y) > -diff.z * 0.91) return
    const d = diff.length()
    const scale = Math.min(1.52, d * 0.143)
    const size = gl.xr.isPresenting ? 0.92 : 0.78
    const projection = cam.projectionMatrix.elements
    const halfX = gl.xr.isPresenting ? 0.75 : 1 / Math.abs(projection[0])
    const halfY = gl.xr.isPresenting ? 0.63 : 1 / Math.abs(projection[5])
    // スマホでは、詠唱の板と右下のボタンの間に置く。px は CSS px の長さ、模型の半径はおよそ 0.5
    const phone = TOUCH && !gl.xr.isPresenting ? screenOf(view) : null, px = phone ? 2 * halfY * size / phone.H : 0
    if (phone) handPos.set((phone.relic.x - phone.W / 2) * px, (phone.H / 2 - phone.relic.y) * px, -size)
    else handPos.set(0.64 * halfX * size, -0.47 * halfY * size, -size)
    handPos.y += Math.sin(t * 4) * 0.009
    handPos.applyQuaternion(q).add(eye)
    const carried = hand.current!
    carried.position.copy(handPos)
    carried.quaternion.copy(q)
    carried.rotateY(-0.24 + 0.21 * Math.sin(t * 2.5))
    carried.rotateZ(0.08 * Math.sin(t * 3))
    carried.scale.setScalar(phone ? 2 * phone.relic.r * px : size * Math.min(halfX * 0.49, halfY * 0.51))
    equipped.current!.geometry = models[card]
    aura.current!.material.color.set(colors[card])
    aura.current!.material.opacity = 0.63 + 0.17 * Math.sin(t * 6)
    // 発光の中心を弱点の表面へ寄せ、結晶の内側に埋もれないようにする。
    const depth = Math.min(d * 0.11, friend ? 0.34 : target && target.key === 'gate' ? 0.36 : 0.42)
    end.lerp(eye, depth / d)
    const fx = flight.current!
    fx.position.copy(end)
    fx.quaternion.copy(q)
    fx.scale.setScalar(scale)
    from.subVectors(handPos, end).applyQuaternion(inverse).divideScalar(scale)
    impact.current!.material.color.set(colors[card])
    impact.current!.material.opacity = 0.68 + 0.22 * Math.sin(t * 9)
    sparks.draw(crystals.current!, blocks.current!, card, from, t, !!friend)
    root.visible = true
  })

  return (
    <>
      <group ref={showcase}>
        {CARD_IDS.map((id, i) => (
          <group key={id} name={`raid-relic-${id}`} position={cardDesk(i)} rotation-y={CARD_YAW}>
            <mesh geometry={models[id]} raycast={noHit}>
              <meshBasicMaterial vertexColors toneMapped={false} />
            </mesh>
            <sprite scale={1.71} position-z={-0.1} raycast={noHit}>
              <spriteMaterial map={map} color={colors[id]} opacity={0.62} transparent depthWrite={false} blending={AdditiveBlending} toneMapped={false} />
            </sprite>
          </group>
        ))}
      </group>
      <group ref={cast} name="raid-relic-cast" visible={false}>
        <group ref={hand}>
          <mesh ref={equipped} geometry={models.user} raycast={noHit}>
            <meshBasicMaterial vertexColors toneMapped={false} />
          </mesh>
          <sprite ref={aura} scale={2.05} position-z={-0.1} raycast={noHit}>
            <spriteMaterial map={map} transparent depthWrite={false} blending={AdditiveBlending} toneMapped={false} />
          </sprite>
        </group>
        <group ref={flight}>
          <sprite ref={impact} scale={2.44} raycast={noHit}>
            <spriteMaterial map={map} transparent depthWrite={false} blending={AdditiveBlending} toneMapped={false} />
          </sprite>
          <instancedMesh ref={crystals} args={[undefined, undefined, 64]} raycast={noHit} frustumCulled={false}>
            <octahedronGeometry args={[1]} />
            <meshBasicMaterial transparent depthWrite={false} blending={AdditiveBlending} toneMapped={false} />
          </instancedMesh>
          <instancedMesh ref={blocks} args={[undefined, undefined, 128]} raycast={noHit} frustumCulled={false}>
            <boxGeometry />
            <meshBasicMaterial transparent depthWrite={false} blending={AdditiveBlending} toneMapped={false} side={DoubleSide} forceSinglePass />
          </instancedMesh>
        </group>
      </group>
    </>
  )
}
