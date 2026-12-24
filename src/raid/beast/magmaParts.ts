/** 溶岩の巨獣の、壊せる所。角と、両腕の岩の手甲。寸法は模型の m（使うときに約 2.5 倍） */
import { both, Surface, type Knot } from './sculpture'

const coal = '#1d1416', rock = '#3a2623', rust = '#7a2c17', ember = '#ff6a1c', hot = '#ffd27a'

/** 頭の骨に付く。根元は岩、先ほど熱い。外へ張り出してから前へ起き上がる */
export function magmaHorns() {
  const g = new Surface()
  for (const s of both) {
    const knots: Knot[] = [
      [s * 0.12, 0.12, -0.06, 0.105, 0.115, coal], [s * 0.26, 0.2, -0.12, 0.125, 0.13, rock], [s * 0.43, 0.29, -0.16, 0.115, 0.12, coal],
      [s * 0.58, 0.43, -0.13, 0.095, 0.1, rock], [s * 0.67, 0.56, -0.03, 0.072, 0.076, rust], [s * 0.68, 0.69, 0.09, 0.046, 0.048, ember], [s * 0.63, 0.79, 0.22, 0.006, 0.006, hot],
    ]
    g.curve(knots, 8, 0.05)
    // 節ごとの岩の輪
    for (const [i, w] of [[1, 0.15], [2, 0.14], [3, 0.117]] as const) {
      const k = knots[i], n = knots[i + 1]
      const at = (q: number): [number, number, number] => [k[0] + (n[0] - k[0]) * q, k[1] + (n[1] - k[1]) * q, k[2] + (n[2] - k[2]) * q]
      g.curve([[...at(-0.12), w * 0.86, w * 0.9, coal], [...at(0.1), w, w, rock], [...at(0.32), w * 0.8, w * 0.84, coal]], 8)
    }
    // 熱い筋
    g.curve([[s * 0.5, 0.42, -0.05, 0.012, 0.02, ember], [s * 0.62, 0.565, 0.045, 0.014, 0.022, hot], [s * 0.64, 0.69, 0.145, 0.004, 0.006, hot]], 4, 1.4)
    // 根元の小さな角
    g.blade([s * 0.2, 0.09, 0.03], [s * 0.46, 0.13, 0.22], 0.055, 0.05, rock, ember, 0.12)
    g.blade([s * 0.2, 0.02, -0.12], [s * 0.5, -0.02, -0.28], 0.06, 0.055, coal, rust, 0.1)
  }
  return g
}

/** 前腕の骨に付く（原点はひじ、−Y が手首）。s は左 +1 */
export function magmaGauntlet(s: number) {
  const g = new Surface()
  const plates = 7
  for (let row = 0; row < 3; row++) for (let i = 0; i < plates; i++) {
    const a = ((i + row * 0.5) / plates) * Math.PI * 2
    const y = -0.06 - row * 0.15, r = 0.165 - row * 0.012
    const x = Math.cos(a), z = Math.sin(a)
    g.blade([x * r, y - 0.1, z * r], [x * (r + 0.115), y + 0.13, z * (r + 0.115)], 0.085, 0.06, i % 2 ? coal : rock, i % 3 ? rust : rock, 0.03)
  }
  // 腕の外側へ立つ 3 本の結晶
  for (let i = 0; i < 3; i++) {
    const y = -0.02 - i * 0.16, l = 0.42 - i * 0.07
    g.blade([s * 0.15, y - 0.07, -0.05], [s * (0.17 + l * 0.72), y + l * 0.55, -0.16 - 0.03 * i], 0.085 - i * 0.012, 0.075 - i * 0.01, coal, ember, 0.35)
    g.blade([s * 0.17, y - 0.06, -0.03], [s * (0.17 + l * 0.6), y + l * 0.44, -0.13], 0.03, 0.03, ember, hot, 1.3)
  }
  // すき間の熱
  g.curve([[0, 0.02, 0, 0.16, 0.16, ember], [0, -0.4, 0, 0.13, 0.13, ember]], 9, 0.85)
  return g
}

const CLAW = {
  magma: [coal, rock, rust, ember, hot], frost: ['#0b2f63', '#16569a', '#3aa3dc', '#8fe6ff', '#f2ffff'], storm: ['#2a1a58', '#8a4a10', '#e09a22', '#ffd45a', '#fffbe0'],
} as const
/** 受付AIの手袋にかぶさる、巨獣から奪った爪の籠手。手袋の座標（指が +Y、手のひらの幅 約 0.7） */
export function clawGlove(species: keyof typeof CLAW) {
  const [a, b, c, d, e] = CLAW[species]
  const g = new Surface()
  // 手の甲：重なった板。すき間が熱い
  g.oval([0, 0.0, -0.05], [0.4, 0.43, 0.23], d, 0, 0, 0.9)
  for (let r = 0; r < 3; r++) for (let i = -1; i <= 1; i++) {
    const x = i * 0.23 + (r % 2 ? 0.05 : -0.02), y = 0.3 - r * 0.25
    g.blade([x, y - 0.17, -0.2], [x * 1.25, y + 0.16, -0.42 + 0.05 * Math.abs(i)], 0.16, 0.1, a, i ? b : c, 0.02)
    g.blade([x, y - 0.15, 0.13], [x * 1.2, y + 0.1, 0.3], 0.14, 0.08, a, b, 0.02)
  }
  // 手首から後ろへ開く籠手
  g.curve([[0, -0.36, -0.02, 0.27, 0.25, d], [0, -0.62, -0.04, 0.31, 0.29, d]], 10, 0.9)
  for (let row = 0; row < 2; row++) for (let i = 0; i < 8; i++) {
    const t = ((i + row * 0.5) / 8) * Math.PI * 2, y = -0.4 - row * 0.2, r = 0.29 + row * 0.05
    const x = Math.cos(t), z = Math.sin(t)
    g.blade([x * r, y + 0.1, z * r], [x * (r + 0.17), y - 0.36, z * (r + 0.17)], 0.135, 0.09, i % 2 ? a : b, c, 0.04)
  }
  // 指ごとの長く曲がった爪。根元に熱い輪
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * 0.19, y = 0.44 - Math.abs(i - 1.4) * 0.05
    g.curve([[x, y - 0.16, 0.02, 0.105, 0.11, a], [x * 1.1, y + 0.16, 0.05, 0.118, 0.12, b], [x * 1.12, y + 0.2, 0.055, 0.1, 0.1, d]], 7, 0.1)
    g.curve([[x * 1.12, y + 0.2, 0.055, 0.095, 0.1, a], [x * 1.35, y + 0.58, 0.14, 0.078, 0.085, c], [x * 1.5, y + 0.92, 0.36, 0.045, 0.05, d], [x * 1.5, y + 1.12, 0.62, 0.005, 0.005, e]], 7, 0.25)
  }
  g.curve([[0.32, -0.02, 0.06, 0.12, 0.12, a], [0.56, 0.2, 0.1, 0.105, 0.105, b], [0.76, 0.46, 0.24, 0.06, 0.06, d], [0.84, 0.66, 0.46, 0.005, 0.005, e]], 7, 0.25)
  // 外へ立つ結晶
  for (let i = 0; i < 3; i++) {
    g.blade([-0.2, -0.12 - i * 0.24, -0.16], [-0.78 + i * 0.1, 0.3 - i * 0.24, -0.5], 0.13 - i * 0.015, 0.11, a, d, 0.4)
    g.blade([-0.22, -0.11 - i * 0.24, -0.13], [-0.68 + i * 0.1, 0.22 - i * 0.24, -0.4], 0.045, 0.045, d, e, 1.4)
  }
  return g
}
