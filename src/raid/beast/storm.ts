/** 雷雲の神獣。前肢を踏みしめる四足獣と、体から独立して回る雷輪。 */
import { MathUtils } from 'three'
import { both, groundContact, REST, Sculpture, stompOf, Surface, type ElementalActor, type Knot, type XYZ } from './sculpture'

const ink = '#160e32', night = '#392865', purple = '#744ce0', violet = '#aa80ff'
const silver = '#b6c5ec', pearl = '#f3f1ff', white = '#fffdeb', ochre = '#ac5d11'
const gold = '#ffbb32', star = '#fff5a3', energy = '#a664ff'
const tau = Math.PI * 2

function face() {
  const g = new Surface()
  // 大きな額から短い鼻梁、先端の黒い鼻へ絞る。左右の頬は口元を包む。
  g.profile([[-1.03, -.06, .86, .78, night], [-.46, .1, 1.29, 1.1, silver],
    [.24, .06, 1.23, 1.02, pearl], [.73, -.064, .9, .7, silver],
    [.93, -.13, .57, .46, night]], 12)
  for (const s of both) {
    // 耳と耳の内側。左右へ倒して、頭頂部の角と区別する。
    g.curve([[s * .77, .58, -.23, .43, .22, ink], [s * 1.08, 1.15, -.32, .42, .26, night],
      [s * 1.53, 1.89, -.62, .026, .026, pearl]], 5)
    g.tri([s * .74, .88, .048], [s * 1.34, .92, -.024], [s * 1.49, 1.75, -.47], purple, violet, white, .22)
    g.curve([[s * .71, .47, -.01, .19, .17, ochre], [s * .98, .92, -.08, .17, .15, gold],
      [s * 1.51, 1.85, -.51, .023, .025, star]], 5, .16)
    // 鬣の白い毛先を頬の横から下へ流す。目の下には雷紋を刻む。
    for (let k = 0; k < 6; k++) {
      const y = .59 - k * .221
      g.blade([s * .89, y, .1], [s * (1.96 - .07 * k), y + .52 - .31 * k, -.4],
        .31, .31, k % 2 ? silver : pearl, white, .15)
    }
    g.blade([s * .35, .31, .81], [s * 1.64, .84, .19], .24, .24, ink, night)
    g.oval([s * .57, .108, .85], [.47, .24, .13], ink, s * .37, s * .56)
    g.oval([s * .62, .106, 1.018], [.317, .103, .092], gold, s * .38, s * .56, 1.8)
    g.oval([s * .62, .111, 1.109], [.058, .118, .04], ink, 0, s * .43)
    g.blade([s * .25, .24, 1.04], [s * 1.42, .82, .52], .089, .13, gold, star, .32)
    g.blade([s * .68, -.09, .89], [s * 1.49, -.066, .56], .102, .13, ink, purple)
    g.blade([s * .72, -.26, .85], [s * 1.29, -.57, .62], .11, .097, purple, gold, .39)
    g.oval([s * .272, -.23, 1.159], [.415, .28, .48], pearl)
    g.blade([s * .455, -.28, 1.33], [s * .45, -.89, 1.42], .113, .12, pearl, white, .15)
    g.oval([s * .324, -.22, 1.569], [.047, .053, .032], night)
    g.curve([[s * .54, -.26, 1.409, .029, .026, gold], [s * 1.36, -.26, 1.29, .026, .019, star],
      [s * 1.93, -.52, .93, .01, .01, white]], 4, .5)
  }
  g.oval([0, -.068, 1.13], [.38, .36, .47], silver)
  g.oval([0, -.148, 1.59], [.33, .159, .164], ink)
  g.oval([0, -.061, 1.686], [.15, .03, .034], purple, 0, 0, .45)
  g.blade([0, .83, .44], [0, .18, 1.12], .25, .172, gold, star, .34)
  return g
}

/** 稲妻の形に折れ曲がる角（壊せる） */
function horns() {
  const g = new Surface()
  for (const s of both) {
    g.curve([[s * .45, .68, .2, .25, .26, ochre], [s * .72, 1.4, -.05, .24, .22, gold], [s * .5, 1.62, -.12, .2, .18, gold],
      [s * 1.02, 2.42, -.3, .16, .15, star], [s * .82, 2.6, -.32, .13, .12, gold], [s * 1.2, 3.5, -.42, .012, .012, white]], 6, .42)
    g.blade([s * .72, 1.42, -.05], [s * 1.42, 1.66, -.2], .15, .14, ochre, star, .5)
    g.blade([s * 1, 2.4, -.3], [s * 1.56, 2.72, -.4], .12, .11, gold, white, .6)
  }
  g.blade([0, 1.0, -.1], [0, 2.1, -.62], .414, .31, night, energy, .6)
  return g
}
/** 前足の雷の腕輪（壊せる）。足首をひと回りする金の輪と、外へ開く角 */
function bangle() {
  const g = new Surface()
  g.curve([[.38, -1.5, -.3, .6, .62, ochre], [.37, -1.72, -.22, .72, .74, gold], [.36, -2.0, -.12, .74, .76, gold], [.35, -2.2, -.02, .62, .64, ochre]], 12, .2)
  g.curve([[.37, -1.8, -.2, .76, .78, star], [.365, -1.9, -.16, .77, .79, star]], 12, 1.1)
  for (let i = 0; i < 7; i++) {
    const a = -1.2 + i * .62, x = .37 + .7 * Math.cos(a), z = -.18 + .7 * Math.sin(a)
    g.blade([x, -1.95, z], [.37 + 1.28 * Math.cos(a), -1.1, -.3 + 1.28 * Math.sin(a)], .17, .15, gold, i % 2 ? white : violet, .35)
  }
  g.oval([.42, -1.86, .58], [.2, .26, .12], energy, 0, 0, 1.2)
  return g
}

function lowerJaw() {
  const g = new Surface()
  g.profile([[0, 0, .63, .23, night], [.58, -.04, .64, .225, ink],
    [1.12, -.07, .49, .19, pearl], [1.34, -.015, .36, .126, silver]], 10)
  g.oval([0, .083, .73], [.52, .14, .62], ink)
  g.oval([0, .149, .71], [.28, .127, .47], purple, 0, 0, .6)
  for (const s of both) for (let i = 0; i < 3; i++) {
    const x = s * (.49 - i * .063)
    g.blade([x, .064, .71 + .191 * i], [x, .29, .74 + .19 * i], .065, .07, pearl, white)
  }
  return g
}

function body() {
  const g = new Surface()
  g.profile([[-4.62, 2.66, .68, .76, ink], [-3.75, 2.96, 1.36, 1.21, night],
    [-2.73, 2.93, 1.16, 1.02, purple], [-1.42, 3.38, 1.67, 1.58, night],
    [-.52, 3.69, 1.79, 1.55, silver], [.17, 3.58, 1.46, 1.31, pearl],
    [.7, 3.54, .85, .87, night]], 14)
  g.oval([0, 4.24, -.74], [1.84, 1.44, 1.2], night)
  // たてがみは肩から胸に回り込ませ、中央は共通の弱点のために空ける。
  for (const s of both) {
    for (let i = 0; i < 10; i++) {
      const a = -.71 + .274 * i
      const x = Math.cos(a), y = Math.sin(a)
      g.blade([s * (1.06 + .43 * x), 4.45 + .83 * y, -.7],
        [s * (1.13 + 1.67 * x), 4.16 + 2.28 * y, -1.42 + .27 * (i % 3)],
        .438, .427, i % 2 ? silver : pearl, white, .09)
      g.blade([s * (1.08 + .34 * x), 4.47 + .85 * y, -.19],
        [s * (1.24 + 1.32 * x), 4.24 + 1.98 * y, -.55],
        .245, .336, i % 3 ? night : ochre, i % 3 ? violet : gold, .24)
    }
    for (let i = 0; i < 4; i++) {
      g.blade([s * .96, 3.92 - .23 * i, .433], [s * (1.91 - .23 * i), 3.32 - .42 * i, .31],
        .31, .31, pearl, silver)
    }
    g.curve([[s * 1.45, 4.39, .23, .163, .139, ochre],
      [s * 1.1, 3.61, .655, .171, .166, gold], [s * .01, 2.52, .685, .155, .152, star]], 7, .19)
    for (let j = 0; j < 3; j++) {
      g.blade([s * 1.19, 3.79 - j * .13, -2.09 - .62 * j],
        [s * 1.47, 2.94 - j * .075, -2.52 - .63 * j], .14, .15, gold, violet)
    }
  }
  return g
}

function paw(rear: boolean) {
  const g = new Surface()
  // 腕の付け根、肘、手首、掌。後肢は飛節を経て前へ踏み出す。
  if (rear) {
    g.curve([[0, .37, -.19, .66, .73, night], [.31, -.49, .67, .61, .68, silver],
      [.38, -1.29, -.19, .42, .38, ink], [.39, -2.18, .04, .27, .26, purple]], 9)
    g.oval([.1, .16, 0], [.73, .84, .94], night)
  } else {
    g.curve([[0, .54, -.51, .64, .75, night], [.24, -.25, -.25, .65, .59, silver],
      [.42, -1.13, -.64, .41, .47, ink], [.34, -2.14, -.06, .51, .42, purple],
      [.34, -2.72, .22, .39, .33, silver]], 9)
    g.oval([.27, -.28, -.18], [.73, .87, .63], night)
    for (let k = 0; k < 3; k++) {
      g.blade([.45, -2.37 + k * .26, -.11], [1.07, -1.75 + k * .38, -.56],
        .21, .261, silver, white)
    }
  }
  const h = rear ? -2.08 : -2.58
  g.curve([[.35, h + .32, .01, .465, .468, gold], [.35, h + .18, .08, .49, .48, ochre],
    [.35, h + .11, .105, .481, .48, star]], 9, .18)
  g.oval([.36, h - .21, .37], [.654, .395, .69], pearl)
  for (let i = -1; i <= 1; i++) {
    const x = .36 + .333 * i
    g.oval([x, h - .293, .861], [.26, .276, .38], silver)
    g.blade([x, h - .269, 1.02], [x + .05 * i, h - .486, 1.415 - .08 * Math.abs(i)],
      .126, .137, night, gold, .16)
  }
  return g
}

function tail() {
  const g = new Surface()
  g.curve([[0, 0, 0, .45, .42, night], [1.27, -.52, -.44, .36, .36, purple],
    [2.78, -.66, -.25, .33, .31, gold], [3.5, -.12, .14, .57, .51, violet],
    [3.52, .9, .4, .42, .53, silver], [3.17, 1.37, .45, .09, .081, white]], 8)
  for (let j = 0; j < 7; j++) {
    const a = j * .41 - .81
    g.blade([3.41, .19, .19], [3.69 + .74 * Math.cos(a), .52 + 1.19 * Math.sin(a), .38],
      .28, .286, j % 2 ? silver : violet, white, .23)
  }
  return g
}

function halo() {
  const g = new Surface()
  // 各節の間に光る三つの鋲と、浮いた菱形の雷石。
  for (let i = 0; i < 10; i++) {
    const theta = tau * i / 10
    const xy = (a: number, r: number, z: number): XYZ => [r * Math.cos(a), r * Math.sin(a), z]
    const band = (radius: number, width: number, z: number, c: string, gleam: number) => {
      const points: Knot[] = []
      for (let k = 0; k <= 6; k++) {
        const a = theta + .048 + k / 6 * (tau / 10 - .096)
        points.push([...xy(a, radius, z), width, width, c])
      }
      g.curve(points, 5, gleam)
    }
    band(3.23, .149, 0, ochre, .14)
    band(3.21, .072, .132, star, .96)
    band(3.47, .042, .095, energy, .94)
    const axis = xy(theta, 3.25, .17)
    g.oval(axis, [.239, .249, .16], night)
    g.oval([axis[0], axis[1], .334], [.132, .128, .12], star, 0, 0, 1.16)
    g.blade(xy(theta, 3.33, .11), xy(theta, 3.995, .12), .153, .159, gold, white, .41)
  }
  return g
}

/** 稲妻は中心の白と外側の紫を重ねる。柔らかい周期で一組ずつ入れ替える。 */
function bolts(seed: number) {
  const g = new Surface()
  for (let i = 0; i < 6; i++) {
    const a = i * tau / 6 + seed
    const points: XYZ[] = []
    for (let j = 0; j < 8; j++) {
      const theta = a + j * .088
      const d = 3.25 + (j === 0 || j === 7 ? 0 : .27 * Math.sin(seed * 15 + j * 8.41 + i * 2.53))
      points.push([d * Math.cos(theta), d * Math.sin(theta), .46 + .14 * Math.sin(j)])
    }
    for (let j = 0; j < 2; j++) {
      const radius = j ? .027 : .073
      g.curve(points.map(([x, y, z]) => [x, y, z + .079 * j, radius, radius, j ? white : purple]), 4, 1.32)
    }
    g.blade(points[3], [4.13 * Math.cos(a + .46), 4.13 * Math.sin(a + .46), .42], .044, .044, violet, white, 1.46)
  }
  return g
}

export function stormLion(): ElementalActor {
  const sculpt = new Sculpture()
  const root = sculpt.root
  root.name = 'raid-storm-beast'
  const chest = sculpt.joint(root, 'storm-breath', [0, 0, 0])
  sculpt.attach(chest, body())
  const head = sculpt.joint(chest, 'storm-head', [0, 5.43, .126])
  sculpt.attach(head, face())
  const jaw = sculpt.joint(head, 'storm-jaw', [0, -.5, .19])
  sculpt.attach(jaw, lowerJaw())
  const plume = sculpt.joint(chest, 'storm-tail', [0, 2.92, -4.09])
  sculpt.attach(plume, tail())
  const crown = sculpt.joint(root, 'storm-halo', [0, 4.51, -2.41])
  sculpt.attach(crown, halo())
  const arcs = [sculpt.attach(crown, bolts(0)), sculpt.attach(crown, bolts(.5))]
  const paws = both.flatMap(s => [true, false].map(rear => {
    const y = rear ? 2.68 : 3.18
    const joint = sculpt.joint(root, 'storm-paw', [s * (rear ? 1.03 : 1.38), y, rear ? -3.29 : -.15])
    joint.scale.x = s
    const ground = groundContact(sculpt.attach(joint, paw(rear)))
    const ring = sculpt.joint(joint, 'storm-bangle', [0, 0, 0])
    if (!rear) sculpt.attach(ring, bangle())
    return { joint, s, rear, ground, ring }
  }))
  const spikes = sculpt.joint(head, 'storm-horns', [0, 0, 0])
  sculpt.attach(spikes, horns())
  const front = (s: number) => paws.find((p) => !p.rear && p.s === s)!.ring
  let phase = 0
  return {
    root,
    jaw,
    parts: { horn: spikes, armR: front(-1), armL: front(1) },
    drive(t, dt, speed, roarTime, warn, down = 0, charge = 0, act = REST) {
      const { up, sink } = stompOf(act.stomp), k = act.beam, back = act.push * k
      const cry = MathUtils.smoothstep(roarTime, 0, .35) * (1 - MathUtils.smoothstep(roarTime, 1.62, 2.33))
      const breath = Math.sin(2.4 * t)
      const walk = Math.min(1, speed * .79)
      phase += dt * 4.2
      chest.position.y = .058 * breath - .08 * warn + .12 * cry - 1.05 * down - .55 * charge + .42 * up - .32 * sink - .4 * k
      chest.position.z = .3 * k - .5 * back
      chest.position.x = .025 * charge * Math.sin(t * 53)
      chest.rotation.set(.12 * down - .2 * up + .1 * sink + .08 * k - .14 * back, 0, -.05 * down)
      head.rotation.set(.047 + .07 * warn - .32 * cry + .42 * down + .16 * charge - .22 * up - .1 * k, .16 * (1 - k) * Math.sin(t * .93) + act.yaw * k, .05 * Math.sin(t))
      jaw.rotation.x = .021 + .026 * breath + .43 * cry + .34 * charge + .5 * k
      plume.rotation.set(.09 * Math.sin(t * 1.36), .12 * Math.sin(t * 1.97), .14 * Math.sin(2.13 * t))
      crown.rotation.z += dt * (.22 + .5 * warn + .84 * cry + 7 * charge) * (1 - down)
      crown.position.y = 4.51 + .11 * Math.sin(t) - 1.6 * down + .9 * charge
      crown.scale.setScalar(1 + .22 * charge)
      arcs[0].visible = Math.sin(t * 3.8) > -.17 || cry > .65
      arcs[1].visible = !arcs[0].visible || warn > .66
      for (const { joint, s, rear, ground } of paws) {
        const step = phase + (s > 0 ? Math.PI : 0) + (rear ? Math.PI * .87 : 0)
        joint.rotation.x = .18 * walk * Math.sin(step)
        joint.position.y = ground(joint.rotation.x) + walk * .37 * Math.max(0, Math.cos(step)) + (rear ? 0 : up * .95)
        if (!rear) joint.rotation.x -= .5 * up
      }
    },
    dispose: () => sculpt.dispose(),
  }
}
