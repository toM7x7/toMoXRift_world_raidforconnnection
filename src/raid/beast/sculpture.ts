/** 飛竜と雷獣の造形。関節ごとに三角形を一枚のバッファへ集め、同じ材質で描く。 */
import {
  BufferGeometry, Color, DoubleSide, Euler, Float32BufferAttribute, Group, Mesh,
  MeshStandardMaterial, Vector3,
} from 'three'

export type XYZ = [number, number, number]
export type Knot = [x: number, y: number, z: number, width: number, depth: number, color: string]
type Row = [z: number, y: number, width: number, height: number, color: string]
export const both = [-1, 1]
const pi2 = 2 * Math.PI
const swatches = new Map<string, Color>()

function swatch(c: string) {
  if (!swatches.has(c)) swatches.set(c, new Color(c))
  return swatches.get(c)!
}

function shellMaterial() {
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: .55, metalness: .09, side: DoubleSide })
  // 発光する眼・鱗・羽根の縁も同一のメッシュに焼き込む。
  m.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute float gleam; varying float vGleam;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGleam=gleam;')
    shader.fragmentShader = 'varying float vGleam;\n' + shader.fragmentShader
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float rim = pow(1.0-clamp(dot(normal,normalize(vViewPosition)),0.0,1.0),3.0);
        totalEmissiveRadiance+=diffuseColor.rgb*(.16+vGleam+rim*.36);
      `)
  }
  m.customProgramCacheKey = () => 'raid-facet-1'
  return m
}

/** 壊せる所（壊れたら隠し、破片にする） */
export type BreakId = 'horn' | 'armL' | 'armR'
/** 技の芝居。beam＝口から光線を撃つ（0〜1）、push＝押し返されている度合い（0〜1）、stomp＝足踏みが当たるまでの秒（負＝前）、yaw＝光線の向き */
export interface Acting { beam: number; push: number; stomp: number; yaw: number }
export const REST: Acting = { beam: 0, push: 0, stomp: -9, yaw: 0 }
const s01 = (x: number) => { const u = Math.min(1, Math.max(0, x)); return u * u * (3 - 2 * u) }
/** 足踏み：上げている量と、落としたあとの沈み */
export function stompOf(t: number) {
  const up = s01((t + 1.45) / 0.75) * (1 - Math.min(1, Math.max(0, (t + 0.2) / 0.2)) ** 2)
  const sink = t < 0 ? 0 : Math.exp(-t * 5) * Math.cos(t * 11)
  return { up: t > 0 ? 0 : up, sink: t > 1.2 ? 0 : sink }
}
export type Breakable = Record<BreakId, Group>
export interface ElementalActor {
  readonly root: Group
  readonly parts: Breakable
  readonly jaw: Group
  /** down は倒れ具合、charge は大技の溜め具合（どちらも 0〜1） */
  drive(t: number, dt: number, speed: number, roar: number, warn: number, down?: number, charge?: number, act?: Acting): void
  dispose(): void
}

/** 足先が地面に触れる軸高。爪の先と肉球の低い頂点だけを初回に控える。 */
export function groundContact(paw: Mesh) {
  const pos = paw.geometry.getAttribute('position')
  let minY = Infinity
  for (let i = 0; i < pos.count; i++) minY = Math.min(minY, pos.getY(i))
  const foot = new Map<number, number>()
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i), z = pos.getZ(i)
    if (y < minY + .8) foot.set(z, Math.min(y, foot.get(z) ?? Infinity))
  }
  const vertices = Array.from(foot.entries())
  return (angle: number) => {
    const sin = Math.sin(angle), cos = Math.cos(angle)
    let height = 0
    for (const [z, y] of vertices) height = Math.max(height, z * sin - y * cos)
    return height
  }
}

export class Sculpture {
  private readonly material = shellMaterial()
  private readonly pieces: BufferGeometry[] = []
  readonly root = new Group()

  joint(parent: Group, name: string, xyz: XYZ) {
    const joint = new Group()
    joint.name = name
    joint.position.fromArray(xyz)
    parent.add(joint)
    return joint
  }

  attach(parent: Group, surface: Surface) {
    const geometry = surface.finish()
    const piece = new Mesh(geometry, this.material)
    piece.castShadow = piece.receiveShadow = true
    piece.raycast = () => {}
    this.pieces.push(geometry)
    parent.add(piece)
    return piece
  }

  dispose() {
    this.material.dispose()
    this.pieces.forEach(p => p.dispose())
  }
}

export class Surface {
  private readonly points: number[] = []
  private readonly colors: number[] = []
  private readonly light: number[] = []

  private vertex(p: XYZ, color: string, gleam: number) {
    this.points.push(...p)
    const { r, g, b } = swatch(color)
    this.colors.push(r, g, b)
    this.light.push(gleam)
  }

  tri(a: XYZ, b: XYZ, c: XYZ, ca: string, cb = ca, cc = ca, gleam = 0) {
    this.vertex(a, ca, gleam)
    this.vertex(b, cb, gleam)
    this.vertex(c, cc, gleam)
  }

  private connect(rings: XYZ[][], colors: string[], gleam: number) {
    const count = rings[0].length
    for (let j = 1; j < rings.length; j++) {
      const p = rings[j - 1], q = rings[j], a = colors[j - 1], b = colors[j]
      for (let i = 0; i < count; i++) {
        const n = (i + 1) % count
        this.tri(p[i], p[n], q[i], a, a, b, gleam)
        this.tri(p[n], q[n], q[i], a, b, b, gleam)
      }
    }
    for (const j of [0, rings.length - 1]) {
      const p = rings[j], color = colors[j]
      for (let i = 2; i < count; i++) {
        this.tri(p[0], p[j ? i - 1 : i], p[j ? i : i - 1], color, color, color, gleam)
      }
    }
  }

  /** 鼻先、胴や胸。正面向きの断面を前後に連ねる。 */
  profile(rows: Row[], count = 10, gleam = 0) {
    this.connect(rows.map(([z, y, w, h]) => Array.from({ length: count }, (_, i): XYZ => {
      const angle = pi2 * i / count
      return [w * Math.cos(angle), y + h * Math.sin(angle), z]
    })), rows.map(row => row[4]), gleam)
  }

  /** 棘や牙の断面は中心線に垂直。前の節の軸を引き継ぎ、ひねりを抑える。 */
  curve(knots: Knot[], count = 6, gleam = 0) {
    const axis = new Vector3(1, 0, 0), tangent = new Vector3(), cross = new Vector3()
    const rings = knots.map(([x, y, z, w, d], j) => {
      const a = knots[Math.max(0, j - 1)], b = knots[Math.min(knots.length - 1, j + 1)]
      tangent.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize()
      if (Math.abs(tangent.dot(axis)) > .96) {
        if (Math.abs(tangent.y) < .85) axis.set(0, 1, 0)
        else axis.set(0, 0, 1)
      }
      axis.addScaledVector(tangent, -tangent.dot(axis)).normalize()
      cross.crossVectors(tangent, axis)
      return Array.from({ length: count }, (_, i): XYZ => {
        const r = w * Math.cos(pi2 * i / count), s = d * Math.sin(pi2 * i / count)
        return [x + axis.x * r + cross.x * s, y + axis.y * r + cross.y * s, z + axis.z * r + cross.z * s]
      })
    })
    this.connect(rings, knots.map(k => k[5]), gleam)
  }

  /** 片側をとがらせた装甲・結晶・毛束。 */
  blade(a: XYZ, b: XYZ, width: number, depth: number, base: string, tip: string, gleam = 0) {
    const mid = (i: number) => a[i] * .71 + b[i] * .29
    this.curve([[...a, width * .55, depth * .55, base],
      [mid(0), mid(1), mid(2), width, depth, base],
      [...b, .006, .006, tip]], 5, gleam)
  }

  oval(at: XYZ, radii: XYZ, color: string, roll = 0, yaw = 0, gleam = 0, pitch = 0) {
    const v = new Vector3(), rot = new Euler(pitch, yaw, roll, 'YXZ')
    const rings = [-1.36, -.68, 0, .68, 1.36].map(lat => Array.from({ length: 9 }, (_, i): XYZ => {
      const a = pi2 * i / 9
      v.set(Math.cos(a) * Math.cos(lat) * radii[0], Math.sin(a) * Math.cos(lat) * radii[1],
        Math.sin(lat) * radii[2]).applyEuler(rot)
      return [at[0] + v.x, at[1] + v.y, at[2] + v.z]
    }))
    this.connect(rings, rings.map(() => color), gleam)
  }

  finish() {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(this.points, 3))
    geometry.setAttribute('color', new Float32BufferAttribute(this.colors, 3))
    geometry.setAttribute('gleam', new Float32BufferAttribute(this.light, 1))
    geometry.computeVertexNormals()
    geometry.computeBoundingSphere()
    return geometry
  }
}
