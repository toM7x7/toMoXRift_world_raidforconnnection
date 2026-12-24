/** 氷晶の飛竜。扇状の指骨と膜が肩から開き、結晶質の首と顎は別に追従する。 */
import { MathUtils } from 'three'
import { both, groundContact, REST, Sculpture, stompOf, Surface, type ElementalActor, type XYZ } from './sculpture'

const ink = '#061936', deep = '#0d3973', sea = '#1674ae', blue = '#30bcd8'
const ice = '#8aeeff', white = '#e2ffff', iris = '#fff39d', light = '#47f4ff'

/** 翼の膜と指骨（壊せる）。腕の骨は残る */
function wings() {
  const g = new Surface()
  const wrist: XYZ = [1.91, 2.34, -.38]
  const fingers: XYZ[] = [
    [5.3, 3.37, -.63], [5.69, 1.81, -.84], [5.18, .02, -1.05],
    [4.05, -1.14, -1.36], [2.78, -1.59, -1.6], [1.21, -1.45, -1.38], [.02, -.9, -.15],
  ]
  // 翼膜は中央の稜線へ光を集め、先端ほど白い。縁はコウモリの翼のような鋸歯状。
  for (let i = 1; i < fingers.length; i++) {
    const a = fingers[i - 1], b = fingers[i]
    const c: XYZ = [a[0] * .38 + b[0] * .38 + wrist[0] * .24,
      a[1] * .38 + b[1] * .38 + wrist[1] * .24, (a[2] + b[2]) * .5 + .25]
    const mid: XYZ = [(c[0] + wrist[0]) * .5, (c[1] + wrist[1]) * .5, c[2] + .18]
    g.tri(wrist, a, mid, deep, ice, sea, .15)
    g.tri(mid, a, c, sea, white, blue, .22)
    g.tri(mid, c, b, sea, blue, ice, .18)
    g.tri(mid, b, wrist, blue, ice, ink, .14)
    g.curve([[...a, .023, .021, ice], [...c, .038, .032, blue], [...b, .025, .02, ice]], 4, .62)
    g.blade([mid[0], mid[1], mid[2] + .04], [c[0], c[1] - .07, c[2] + .03], .037, .022, sea, white, .33)
  }
  for (const [i, finger] of fingers.entries()) {
    const d = i === 0 ? .22 : .12
    g.curve([[...wrist, d, d, deep],
      [(wrist[0] + finger[0]) * .5, (wrist[1] + finger[1]) * .5, finger[2] + .12, d * .6, d * .8, sea],
      [...finger, .025, .025, white]], 6, .12)
  }
  g.oval(wrist, [.44, .42, .36], blue)
  g.blade([1.69, 2.1, -.25], [2.38, 3.62, -.55], .3, .23, blue, white, .32)
  for (let i = 0; i < 4; i++) {
    const k = i / 4
    g.blade([1.92 + k * 2.8, 2.33 + k * .84, -.31 - k * .2],
      [2.89 + k * 3.4, 3.19 + k * .56, -.42], .19 - .025 * i, .14, sea, white, .34)
  }
  return g
}

/** 肩から手首までの骨。膜が破れても残る */
function wingArm() {
  const g = new Surface()
  const wrist: XYZ = [1.91, 2.34, -.38]
  g.curve([[0, 0, 0, .44, .48, deep], [.99, .79, .34, .32, .3, sea], [...wrist, .26, .31, deep]], 8)
  g.oval(wrist, [.4, .38, .33], sea)
  // 折れた指骨の根元
  g.blade(wrist, [2.9, 2.62, -.5], .13, .13, deep, ice, .1)
  g.blade(wrist, [2.7, 1.86, -.6], .11, .11, deep, ice, .1)
  g.blade(wrist, [2.2, 1.35, -.62], .1, .1, deep, ice, .1)
  return g
}
function dragonHead() {
  const g = new Surface()
  g.profile([[-1.23, .23, .46, .47, deep], [-.54, .22, .97, .82, sea],
    [.06, .16, .91, .79, blue], [.63, .01, .68, .5, sea], [1.31, -.14, .46, .29, deep],
    [1.54, -.18, .37, .24, deep]], 10)
  // 鼻梁の氷棘。
  g.curve([[0, .91, -.32, .27, .18, ice], [0, .66, .41, .24, .14, blue],
    [0, .18, .98, .16, .12, ice], [0, .05, 1.55, .086, .052, white]], 5, .25)
  for (const s of both) {
    g.blade([s * .73, .18, -.33], [s * 1.68, .87, -1.64], .24, .32, deep, ice)
    g.blade([s * .76, -.19, -.33], [s * 1.38, -.34, -1.42], .23, .25, sea, ice)
    // 眼窩と眼光を額の影から正面へ出す。
    g.oval([s * .59, .19, .61], [.37, .2, .128], ink, s * .35, s * .64)
    g.oval([s * .61, .173, .753], [.268, .106, .091], iris, s * .35, s * .64, 1.28)
    g.oval([s * .614, .174, .859], [.029, .108, .036], ink, 0, s * .52)
    g.blade([s * .32, .29, .87], [s * 1.2, .79, .16], .118, .19, sea, white, .24)
    g.oval([s * .24, -.039, 1.527], [.11, .048, .04], ink, s * .21)
    g.blade([s * .32, -.22, 1.22], [s * .33, -.89, 1.2], .123, .11, ice, white, .25)
    for (let j = 0; j < 3; j++) {
      const z = .36 + j * .25, x = s * (.63 - .09 * j)
      g.blade([x, -.23, z], [x * .94, -.46 - .03 * j, z + .02], .075, .07, ice, white, .3)
    }
  }
  return g
}

/** 冠のように後ろへ流れてから立つ氷の角（壊せる） */
function horns() {
  const g = new Surface()
  g.blade([0, .63, -.22], [0, 1.95, -.83], .36, .25, sea, white, .3)
  for (const s of both) {
    g.curve([[s * .5, .5, -.3, .31, .36, deep], [s * .95, .98, -.72, .28, .3, sea],
      [s * 1.42, 1.5, -1.02, .21, .23, blue], [s * 1.68, 2.3, -.94, .13, .14, ice], [s * 1.6, 3.02, -.6, .012, .009, white]], 7, .24)
    g.blade([s * 1.02, 1.04, -.74], [s * 1.95, 1.2, -1.3], .19, .19, sea, white, .3)
    g.blade([s * 1.45, 1.6, -1], [s * 2.2, 2.1, -1.15], .15, .15, blue, white, .35)
    g.blade([s * .3, .66, -.24], [s * .55, 1.5, -.6], .2, .18, sea, white, .28)
  }
  return g
}

function jaw() {
  const g = new Surface()
  g.profile([[-.24, .03, .62, .23, sea], [.41, -.06, .56, .26, blue],
    [1.04, -.11, .44, .2, ice], [1.36, -.06, .32, .12, deep]], 9)
  g.oval([0, .084, .67], [.45, .092, .73], '#072c5d')
  g.oval([0, .153, .57], [.25, .047, .61], light, 0, 0, .95)
  for (const s of both) for (let j = 0; j < 3; j++) {
    const x = s * (.43 - .05 * j), z = .5 + j * .26
    g.blade([x, .014, z], [x, .2, z + .02], .052, .056, ice, white, .28)
  }
  return g
}

function trunk() {
  const g = new Surface()
  g.profile([[-4.19, 2.69, .52, .55, deep], [-3.05, 2.89, 1.34, 1.18, sea],
    [-1.92, 3.14, 1.57, 1.6, deep], [-.91, 3.6, 1.42, 1.58, sea], [.18, 3.6, .97, 1.25, blue],
    [.66, 3.55, .64, .85, ice]], 14)
  g.curve([[0, 3.78, -1.23, 1.27, 1.1, sea], [0, 4.93, -1.02, .96, .83, blue],
    [0, 5.55, -.64, .72, .78, deep], [0, 5.89, .03, .7, .6, sea]], 11)
  for (let j = 0; j < 4; j++) {
    g.oval([0, 4.21 + .34 * j, .059 + j * .073], [.77 - j * .083, .29, .25], j % 2 ? ice : white)
  }
  for (const s of both) {
    for (let j = 0; j < 5; j++) {
      const z = -.84 - .57 * j
      g.blade([s * .73, 4.29 - .19 * j, z], [s * (1.61 - .11 * j), 5.4 - .22 * j, z - .56],
        .37, .24, deep, ice, .22)
      g.blade([s * .66, 4.24 + j * .28, -.74 + j * .09],
        [s * (1.72 - j * .107), 4.37 + j * .33, -1.01], .19, .27, blue, white, .29)
    }
    for (let i = 0; i < 4; i++) {
      const y = 2.78 + .414 * i
      g.blade([s * .53, y, .41], [s * 1.55, y + .35, -.51], .3, .26, ice, blue)
    }
  }
  g.curve([[0, 2.77, -3.61, .61, .65, deep], [-1.16, 1.98, -4.66, .51, .49, sea],
    [-2.76, 1.14, -4.01, .34, .28, blue], [-3.56, .79, -2.41, .21, .16, sea],
    [-3.73, 1.34, -.92, .08, .08, ice]], 8)
  for (let i = 0; i < 3; i++) g.blade([-3.73, 1.24, -1.03], [-3.39 - i * .36, 1.66 + i * .23, -.05], .21, .11, sea, white, .4)
  return g
}

function hindleg() {
  const g = new Surface()
  g.curve([[0, .35, -.6, .63, .64, deep], [.39, -.48, .23, .71, .63, sea],
    [.55, -1.32, -.42, .47, .43, deep], [.49, -2.14, .42, .39, .37, blue]], 8)
  g.oval([.4, -.53, .11], [.58, .61, .61], sea)
  g.blade([.5, -.6, .33], [.88, .26, .82], .25, .19, ice, white, .22)
  g.blade([.5, -1.61, -.29], [.85, -1.01, -1.16], .19, .14, deep, ice)
  g.oval([.51, -2.35, .74], [.58, .32, .63], deep)
  for (let i = -1; i <= 1; i++) {
    const x = .51 + i * .33
    g.curve([[x, -2.29, .71, .21, .24, sea], [x + i * .06, -2.36, 1.17, .16, .17, blue],
      [x + i * .12, -2.56, 1.55, .012, .01, white]], 6, .15)
  }
  return g
}

export function frostDragon(): ElementalActor {
  const sculpt = new Sculpture()
  const root = sculpt.root
  root.name = 'raid-frost-beast'
  const chest = sculpt.joint(root, 'frost-breath', [0, 0, 0])
  sculpt.attach(chest, trunk())
  const skull = sculpt.joint(chest, 'frost-head', [0, 5.89, .08])
  sculpt.attach(skull, dragonHead())
  const mouth = sculpt.joint(skull, 'frost-jaw', [0, -.54, .02])
  sculpt.attach(mouth, jaw())
  const joints = both.map(s => {
    const wing = sculpt.joint(chest, 'frost-wing', [s * .98, 4.37, -1.16])
    wing.scale.x = s
    sculpt.attach(wing, wingArm())
    const sail = sculpt.joint(wing, 'frost-sail', [0, 0, 0])
    sculpt.attach(sail, wings())
    const leg = sculpt.joint(root, 'frost-paw', [s * 1.01, 2.66, -1.58])
    leg.scale.x = s
    const ground = groundContact(sculpt.attach(leg, hindleg()))
    return { wing, sail, leg, s, ground }
  })
  const crown = sculpt.joint(skull, 'frost-horns', [0, 0, 0])
  sculpt.attach(crown, horns())
  let phase = 0
  return {
    root,
    jaw: mouth,
    parts: { horn: crown, armR: joints[0].sail, armL: joints[1].sail },
    drive(t, dt, speed, roarTime, warn, down = 0, charge = 0, act = REST) {
      const { up, sink } = stompOf(act.stomp), k = act.beam, back = act.push * k
      const cry = MathUtils.smoothstep(roarTime, 0, .52) * (1 - MathUtils.smoothstep(roarTime, 1.46, 2.6))
      const breath = Math.sin(t * 1.92)
      chest.position.y = .085 * breath + .11 * cry - 1.35 * down - .5 * charge + .5 * up - .4 * sink - .35 * k
      chest.position.z = .3 * k - .5 * back
      chest.position.x = .025 * charge * Math.sin(t * 53)
      chest.rotation.set(.1 * down - .16 * up + .12 * sink + .1 * k - .16 * back, 0, .07 * down)
      // 見上げる人へ顔を向ける（上げたままだと、顎の裏と歯しか見えない）
      skull.rotation.set(.4 + .036 * breath - .26 * cry + .24 * down + .2 * charge - .2 * up - .16 * k, .13 * (1 - k) * Math.sin(t * .73) + act.yaw * k, .046 * Math.cos(t * 1.38))
      mouth.rotation.x = .086 + .043 * breath + .47 * cry + .09 * warn + .4 * charge + .55 * k
      phase += dt * 3.5
      const walking = Math.min(1, speed * .68)
      for (const { wing, leg, s, ground } of joints) {
        const flex = .08 * Math.sin(1.92 * t - .69) + cry * .085
        wing.rotation.z = s * (flex - .074 - warn * .08 - .5 * down + .55 * charge + .8 * up - .3 * sink + .35 * k)
        wing.rotation.y = s * (.16 - breath * .094 - .12 * cry)
        leg.rotation.x = .21 * walking * s * Math.sin(phase)
        leg.position.y = ground(leg.rotation.x) + .37 * walking * Math.max(0, s * Math.cos(phase))
      }
    },
    dispose: () => sculpt.dispose(),
  }
}
