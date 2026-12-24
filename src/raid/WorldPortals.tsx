/**
 * 接続広場から別ワールドを覗く小さな窓。島も樹も立体で、手前に水と花がこぼれる。
 * 実際の移動ゲートではなく、ポータルの風景だけを描く。外部素材・物理・入力は不要。
 */
import { useFrame } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { Color, Group, IcosahedronGeometry, Object3D, type InstancedMesh, type MeshBasicMaterial } from 'three'
import { Blocks, rng, useArtwork, type Block, type Paint } from './Architecture'
import { raid } from './director'
import { TURN, turnT } from './fx'

const TAU = Math.PI * 2
const sides = [-1, 1]
const gold = '#ffe4a0'
const snow = '#fff8ed'
const jade = '#8affea'
const cherry = '#ff9aba'

/** 奥行きのある雲海と遠山は円盤1枚に焼き込む。空と島は独立して視差がつく。 */
function sky(shrine: boolean): Paint {
  return (g, size) => {
    const random = rng(shrine ? 164 : 810)
    g.scale(size / 640, size / 640)
    const wash = g.createLinearGradient(0, 0, 0, 640)
    const palette = shrine
      ? ['#482576', '#b6559a', '#ffae85', '#ffa7b1', '#733d89']
      : ['#106ae1', '#40caff', '#d3ffec', '#85ddfd', '#247cd4']
    palette.forEach((c, i) => wash.addColorStop(i / 4, c))
    g.fillStyle = wash
    g.fillRect(0, 0, 640, 640)
    const sunX = shrine ? 223 : 430
    const glow = g.createRadialGradient(sunX, 162, 25, sunX, 162, 202)
    glow.addColorStop(0, '#ffefbadd')
    glow.addColorStop(1, '#ffe8bd00')
    g.fillStyle = glow
    g.fillRect(0, 0, 640, 370)
    const oval = (x: number, y: number, rx: number, ry: number, c: string) => {
      g.fillStyle = c
      g.beginPath()
      g.ellipse(x, y, rx, ry, 0, 0, TAU)
      g.fill()
    }
    oval(sunX, 162, shrine ? 74 : 49, shrine ? 74 : 49, '#fff9ce')
    for (let i = 0; i < 85; i++) {
      const x = random() * 640, y = random() * 220, r = random() * 1.7 + 0.5
      oval(x, y, r, r, '#fff7d6af')
    }
    for (let layer = 0; layer < 3; layer++) {
      g.fillStyle = (shrine ? ['#c36e88', '#a34877', '#663977'] : ['#86d1de', '#529ab8', '#506b99'])[layer]
      g.beginPath()
      g.moveTo(0, 640)
      for (let i = 0; i <= 36; i++) {
        const y = 265 + layer * 56 + Math.sin(i * .63 + layer) * 32 + random() * 34
        g.lineTo(i * 18, y)
      }
      g.lineTo(640, 640)
      g.fill()
    }
    for (let i = 0; i < 44; i++) {
      const x = random() * 730 - 50, y = i < 14 ? random() * 120 + 100 : 400 + random() * 200
      const width = 44 + random() * 105
      const cloud = shrine ? '#ffd6b98c' : '#f1ffffbe'
      oval(x, y, width, i < 14 ? 2 : 11, cloud)
      if (i >= 14) for (let j = 0; j < 4; j++) oval(x + (j - 1.5) * 26, y - random() * 16, 34, 15 + random() * 12, cloud)
    }
    for (let i = 0; i < 6; i++) {
      const x = sunX - 55 + i * 21, y = 211 - i * 5 + random() * 12
      g.beginPath()
      g.moveTo(x - 9, y - 4)
      g.quadraticCurveTo(x, y - 5, x, y + 1)
      g.quadraticCurveTo(x + 4, y - 5, x + 10, y - 4)
      g.lineWidth = 2.3
      g.strokeStyle = shrine ? '#632952' : '#305d90'
      g.stroke()
    }
    const rim = g.createRadialGradient(320, 320, 252, 320, 320, 320)
    rim.addColorStop(0, '#ffffff00')
    rim.addColorStop(.8, shrine ? '#ffaac197' : '#8cffffac')
    rim.addColorStop(1, '#fffefa')
    g.fillStyle = rim
    g.fillRect(0, 0, 640, 640)
  }
}

/** 土台の岩、雲、花や葉を同じ正二十面体で描く。色は面ごとの陰影と個体色を掛け合わせる。 */
function Facets({ parts }: { parts: Block[] }) {
  const ref = useRef<InstancedMesh>(null)
  const geometry = useMemo(() => new IcosahedronGeometry(1, 0), [])
  useEffect(() => () => geometry.dispose(), [geometry])
  useLayoutEffect(() => {
    const m = ref.current!, o = new Object3D(), c = new Color()
    parts.forEach(([x, y, z, w, h, d, color, rz = 0, ry = 0, rx = 0], i) => {
      o.position.set(x, y, z)
      o.rotation.set(rx, ry, rz)
      o.scale.set(w, h, d)
      o.updateMatrix()
      m.setMatrixAt(i, o.matrix)
      m.setColorAt(i, c.set(color))
    })
    m.instanceMatrix.needsUpdate = true
    if (m.instanceColor) m.instanceColor.needsUpdate = true
    m.computeBoundingSphere()
  }, [parts])
  return <instancedMesh ref={ref} args={[geometry, undefined, parts.length]}>
    <meshStandardMaterial roughness={1} flatShading />
  </instancedMesh>
}

function island(shrine: boolean) {
  const r = rng(shrine ? 915 : 228)
  const facets: Block[] = [], wood: Block[] = [], lights: Block[] = []
  const choose = (c: string[]) => c[Math.floor(c.length * r())]
  const rock = shrine ? ['#555183', '#563967', '#914984'] : ['#346389', '#374871', '#466c91']
  const grass = shrine ? ['#bd5284', '#ff8f8f', '#ed799a'] : ['#8edc47', '#6be562', '#bee949']
  const leaves = shrine ? ['#ff5aad', '#ff93c5', '#ffc4de', '#f777ac'] : ['#64e762', '#aadd38', '#40cb63', '#92f46e']
  const bark = shrine ? '#572947' : '#804034'
  // 層を重ねた台地。底ほど細く、外周に欠け・垂れ下がる根を作る。
  facets.push([0, -.9, 0, 2.13, .96, 1.43, rock[0]], [0, -.47, 0, 2.42, .45, 1.56, grass[0]])
  for (let i = 0; i < 19; i++) {
    const a = i * TAU / 19
    const x = Math.cos(a) * 1.79, z = Math.sin(a) * 1.05
    const height = .42 + r() * .49
    facets.push([x * .9, -.85, z, .62, height, .52, choose(rock), x * -.26, a],
      [x, -.46, z, .61, .22 + r() * .17, .53, choose(grass), 0, a])
    if (i % 3 === 0) facets.push([x * .66, -1.25, z * .8, .28, .53 + r() * .4, .28, rock[1], x * -.24])
    if (z > 0 && i % 2) {
      for (let j = 0; j < 6; j++) {
        facets.push([x + Math.sin(j) * .06, -.56 - j * .125, z + .43, .105, .16, .105, choose(grass), j % 2 ? .6 : -.6])
      }
    }
  }

  function branch(x: number, y: number, z: number, dx: number, dy: number, width: number) {
    wood.push([x + dx / 2, y + dy / 2, z, width, Math.hypot(dx, dy) + .07, width, bark, -Math.atan2(dx, dy)])
  }
  function bush(x: number, y: number, z: number, size: number) {
    facets.push([x, y, z, size, size * .78, size * .82, leaves[2], -.12])
    for (let i = 0; i < 13; i++) {
      const a = i * 2.4, q = .34 + .31 * r()
      facets.push([x + .65 * size * Math.cos(a), y + (.57 * r() - .17) * size, z + .52 * size * Math.sin(a),
        q * size, q * size * .83, q * size, choose(leaves), r(), a])
    }
  }
  // 大樹を一方に寄せ、反対側に光源と小さな見どころを置く。
  const x = shrine ? 1.24 : -.7, z = shrine ? -.48 : -.28
  branch(x, -.38, z, .16, .83, .31)
  branch(x + .16, .4, z, -.31, .97, .18)
  branch(x + .03, .66, z, -.74, .45, .12)
  branch(x + .11, .53, z, .64, .38, .14)
  bush(x - .11, 1.68, z, shrine ? .72 : .89)
  bush(x - .69, 1.24, z, shrine ? .48 : .74)
  bush(x + .73, 1.02, z, .65)
  for (const side of sides) {
    bush(side * 1.69, -.03, .32, .37)
    for (let i = 0; i < 4; i++) {
      const px = side * (1.18 + r() * .63)
      lights.push([px, -.04 + r() * .2, .52 + r() * .11, .09, .09, .08, i % 2 ? snow : gold, .7])
    }
  }

  if (shrine) {
    const vermilion = '#ff4930'
    const ink = '#342643'
    const cx = -.43
    // 両端が反る笠木、扁額、しめ縄、灯籠と石段。
    wood.push([cx, 1.39, .28, 2.42, .16, .21, vermilion],
      [cx, 1.56, .28, 2.53, .19, .32, ink], [cx, 1.03, .28, 2.18, .12, .19, vermilion],
      [cx, 1.24, .47, .28, .38, .08, ink])
    lights.push([cx, 1.25, .524, .11, .2, .029, gold])
    for (const side of sides) {
      const p = cx + side * .78
      wood.push([p, .55, .28, .18, 1.74, .19, vermilion, side * .058],
        [p + side * .04, -.09, .28, .24, .39, .24, ink],
        [cx + side * 1.28, 1.6, .28, .42, .2, .32, ink, side * .21])
      lights.push([cx + side * .37, .76, .41, .77, .044, .05, gold, side * .22])
      wood.push([cx + side * .32, .68, .43, .077, .24, .058, snow, -side * .22])
      const lantern = side * 1.47
      wood.push([lantern, -.12, .72, .12, .6, .12, ink], [lantern, .4, .72, .41, .08, .41, ink])
      lights.push([lantern, .25, .72, .24, .24, .24, gold])
    }
    for (let j = 0; j < 4; j++) {
      wood.push([cx, -.12 - .085 * j, .6 + j * .27, 1.08 + .08 * j, .17, .29, j % 2 ? '#aea7cc' : '#ddd0e7'])
    }
    bush(-1.82, .48, -.48, .58)
  } else {
    // 岩棚の上を走る水路。滝は下で3筋に分かれ、雲海の上へ落ちる。
    for (let j = 0; j < 3; j++) {
      const x = 1 + j * .37
      wood.push([x, .35 - j * .13, -.42, .11, 1.12, .11, bark])
      for (let k = 0; k < 3; k++) {
        const w = .44 - .075 * k
        facets.push([x, .52 + k * .28 - j * .13, -.42, w, .54, w, ['#067f7d', '#12b278', '#5bdb71'][k]])
      }
    }
    lights.push([.62, -.13, .69, .82, .09, 1.54, '#62ddff'])
    for (let k = 0; k < 9; k++) {
      const h = 1.34 + r() * .65
      lights.push([.18 + k * .105, -.13 - h * .5, 1.43 + .14 * r(), .13, h, .11,
        choose(['#46c7ff', '#77f6ff', '#a7f9fe', '#389cf3']), 0, 0, -.13])
    }
    for (let i = 0; i < 16; i++) {
      const top = i % 2 === 0
      facets.push([.13 + r() * .93, top ? -.12 : -1.95 + r() * .26, top ? 1.47 : 1.75, .15, .11, .14, '#ebffff'])
    }
    for (const side of sides) {
      for (let j = 0; j < 5; j++) {
        facets.push([side * (1.67 + j * .21), side * 1.43 + .35 + r() * .13, -.24, .42, .19 + r() * .18, .33, '#f3ffff'])
      }
    }
  }
  return { facets, wood, lights }
}

function Portal({ shrine }: { shrine: boolean }) {
  const side = shrine ? 1 : -1
  const accent = shrine ? cherry : jade
  const map = useArtwork(useMemo(() => sky(shrine), [shrine]), 640, 640)
  const scene = useMemo(() => island(shrine), [shrine])
  const ticks = useMemo(() => {
    const list: Block[] = []
    for (let i = 0; i < 64; i++) {
      const a = TAU * i / 64
      const major = i % 8 === 0
      list.push([3.43 * Math.cos(a), 3.43 * Math.sin(a), .12, major ? .24 : .075,
        major ? .16 : .037, .078, major ? snow : accent, a])
    }
    return list
  }, [accent])
  const motes = useMemo(() => {
    const r = rng(313)
    const out: Block[] = []
    for (let i = 0; i < 46; i++) {
      const a = r() * TAU, d = 1.3 + r() * 1.34
      out.push([d * Math.cos(a), d * Math.sin(a), .5 + r() * 2.12, shrine ? .088 : .048, .048, .03, i % 3 ? snow : gold, a + .55])
    }
    return out
  }, [shrine])
  const fragments = useMemo(() => {
    const pieces: Block[] = []
    // 途切れた内周と、外へずれた信号の欠片。一括描画し、色が見えなくても断線だと分かるようにする。
    for (let i = 0; i < 96; i++) {
      const a = i * TAU / 96
      if (i % 12 > 8) continue
      const radius = i % 24 === 8 ? 3.59 : 3.19
      pieces.push([radius * Math.cos(a), radius * Math.sin(a), .23, .115, .211, .09,
        i % 12 === 0 ? '#ffd4bd' : '#ff504f', a])
      if (i % 12 < 5) pieces.push([3.51 * Math.cos(a), 3.51 * Math.sin(a), .18, .043, .24, .065, '#f42d5d', a])
    }
    return pieces
  }, [])
  const index = useRef<Group>(null), float = useRef<Group>(null), glints = useRef<Group>(null)
  const broken = useRef<Group>(null), backdrop = useRef<MeshBasicMaterial>(null)
  const previous = useRef<boolean | null>(null), restoredAt = useRef(-1), lit = useRef({ v: 1, drawn: -1 })
  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime
    const b = raid.b
    const connected = b.status === 'idle' || b.status === 'won' ||
      (b.status === 'running' && (b.act === 1 || (turnT() ?? 1e9) < TURN.reveal || (shrine ? b.done.eye : b.done.gate)))
    if (connected !== previous.current) {
      if (connected && previous.current === false) restoredAt.current = t
      previous.current = connected
      index.current!.visible = glints.current!.visible = connected
      broken.current!.visible = !connected
      lit.current.drawn = -1
    }
    // 戦っているあいだは窓を暗くして、敵を主役にする
    const l = lit.current, want = b.status === 'running' ? .3 : 1
    l.v += (want - l.v) * Math.min(1, dt * 1.6)
    if (Math.abs(l.v - l.drawn) > .004) {
      l.drawn = l.v
      backdrop.current!.color.set(connected ? '#ffffff' : '#8a607f').multiplyScalar(l.v)
      for (const part of float.current!.children) {
        const material = (part as InstancedMesh).material
        if (!Array.isArray(material) && 'color' in material && material.color instanceof Color) {
          material.color.set(connected ? '#ffffff' : '#68597c').multiplyScalar(l.v)
        }
      }
    }
    // 切断中は島が静止。復旧直後だけ枠を軽く膨らませ、再び浮遊を始める。
    if (!connected) {
      broken.current!.rotation.z = side * .1 * Math.sin(t * .72)
      float.current!.position.y = -.11
      return
    }
    const u = Math.min(1, (t - restoredAt.current) / .88)
    index.current!.scale.setScalar(1 + .065 * Math.sin(Math.PI * u))
    index.current!.rotation.z = side * t * .048
    float.current!.position.y = -.11 * (1 - u) + u * .082 * Math.sin(t * 1.1 + side)
    glints.current!.rotation.z = side * t * .102
  })
  return (
    <group position={[side * 12.4, 7.75, -12.8]} rotation-y={-side * .48} name={shrine ? 'world-sakura' : 'world-cascade'}>
      <mesh>
        <circleGeometry args={[3.24, 80]} />
        <meshBasicMaterial ref={backdrop} map={map} toneMapped={false} />
      </mesh>
      <mesh>
        <torusGeometry args={[3.31, .2, 8, 80]} />
        <meshStandardMaterial color="#293360" roughness={.34} metalness={.28} />
      </mesh>
      <group ref={index}>
        <mesh position-z={.13}>
          <torusGeometry args={[3.185, .069, 6, 80]} />
          <meshBasicMaterial color={accent} toneMapped={false} />
        </mesh>
        <mesh position-z={.05}>
          <torusGeometry args={[3.53, .032, 5, 80]} />
          <meshBasicMaterial color={accent} toneMapped={false} />
        </mesh>
        <Blocks parts={ticks} />
      </group>
      <group name="connection-broken" ref={broken} visible={false}><Blocks parts={fragments} /></group>
      <group ref={float} position-z={1.49} rotation-x={.29}>
        <Facets parts={scene.facets} />
        <Blocks parts={scene.wood} />
        <Blocks parts={scene.lights} />
      </group>
      <group ref={glints}><Blocks parts={motes} /></group>
    </group>
  )
}

/** 接続中は2面で18ドロー、両方の切断中は12ドロー。 */
export function WorldPortals() {
  return <><Portal shrine={false} /><Portal shrine /></>
}
