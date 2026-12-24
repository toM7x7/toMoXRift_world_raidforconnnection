import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import { Color, Vector4, type Mesh, type ShaderMaterial } from 'three'
import { swing } from './combat'
import { raid } from './director'
import { ROOM_BOUNDS } from './layout'

// 板の横方向を角度、縦方向を距離に変換。判定と同じ水平の扇だけを描く。
const vertex = /* glsl */ `
  uniform float uHalf;
  varying vec2 vPoint;
  varying vec2 vWorld;
  void main() {
    float a = (uv.x * 2.0 - 1.0) * uHalf;
    vPoint = uv.y * vec2(sin(a), -cos(a));
    vec4 world = modelMatrix * vec4(vPoint.x, 0.0, vPoint.y, 1.0);
    vWorld = world.xz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`

const fragment = /* glsl */ `
  uniform vec3 uColor;
  uniform vec4 uBounds;
  uniform float uHalf, uReach, uHit, uTime;
  varying vec2 vPoint;
  varying vec2 vWorld;

  float line(float d, float width, float aa) {
    return 1.0 - smoothstep(width, width + aa, abs(d));
  }

  void main() {
    float r = length(vPoint);
    float aa = clamp(fwidth(r), 0.002, 0.024);
    if (vWorld.x < uBounds.x || vWorld.x > uBounds.y ||
        vWorld.y < uBounds.z || vWorld.y > uBounds.w || r < 0.001) discard;

    // 半径は射程比、線幅はメートル基準。床の警告が読めるように面は塗らない。
    float progress = min(uTime / 0.7, 1.0);
    float front = 1.0 - pow(1.0 - progress, 1.55);
    float d = r - front;
    float rim = line(d, 0.037 / uReach, aa);
    float wake = line(d + 0.102 / uReach, 0.013 / uReach, aa);
    float edgeDist = -vPoint.y * sin(uHalf) - abs(vPoint.x) * cos(uHalf);
    float edge = line(edgeDist, 0.018 / uReach, aa) * (1.0 - smoothstep(-0.05, 0.0, d));
    float alpha = max(0.26 * edge, max(0.72 * rim, 0.32 * wake * uHit));

    // 空振りは薄い破線。命中時はカードの色の二重波。
    if (uHit < 0.5) {
      float angle = atan(vPoint.x, -vPoint.y);
      alpha *= 0.65 * smoothstep(-0.35, 0.15, cos(10.0 * 3.141593 * angle / uHalf));
    }
    alpha *= smoothstep(0.12, 0.55, r * uReach) * (1.0 - smoothstep(0.69, 1.0, uTime));
    gl_FragColor = vec4(mix(uColor, vec3(1.0), 0.22 * rim), alpha);
    #include <colorspace_fragment>
  }
`

/** 手元の押下ごとに一度だけ。移動・振り向きには追従せず、判定した位置に波を残す。 */
export function AttackArc() {
  const mesh = useRef<Mesh>(null)
  const material = useRef<ShaderMaterial>(null)
  const last = useRef(swing.serial)
  const start = useRef(0)
  const uniforms = useMemo(() => ({
    uColor: { value: new Color() }, uBounds: { value: new Vector4() },
    uHalf: { value: 0 }, uReach: { value: 1 }, uHit: { value: 0 }, uTime: { value: 0 },
  }), [])

  useFrame(({ clock }) => {
    const arc = mesh.current
    const u = material.current?.uniforms
    if (!arc || !u) return
    if (last.current !== swing.serial) {
      last.current = swing.serial
      const { x, y, z, dx, dz, room, reach, half, color, hit } = swing
      arc.visible = false
      if (!room || room !== raid.myRoom || reach <= 0 || half <= 0) return
      const b = ROOM_BOUNDS[room]
      u.uBounds.value.set(b.x0, b.x1, b.z0, b.z1)
      u.uColor.value.set(hit ? color : '#a7bfd8')
      u.uHalf.value = half
      u.uReach.value = reach
      u.uHit.value = hit ? 1 : 0
      arc.position.set(x, y + 0.053, z)
      arc.rotation.y = Math.atan2(-dx, -dz)
      arc.scale.setScalar(reach)
      start.current = clock.elapsedTime
      arc.visible = true
    }
    if (!arc.visible) return
    const age = (clock.elapsedTime - start.current) / 0.36
    if (age >= 1 || raid.myRoom !== swing.room) arc.visible = false
    else u.uTime.value = age
  })

  return <mesh ref={mesh} name="raid-attack-arc" visible={false} raycast={() => {}}>
    <planeGeometry args={[2, 2, 64, 1]} />
    <shaderMaterial ref={material} uniforms={uniforms} vertexShader={vertex} fragmentShader={fragment}
      transparent depthWrite={false} toneMapped={false} />
  </mesh>
}
