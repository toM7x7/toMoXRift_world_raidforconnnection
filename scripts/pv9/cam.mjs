/** PV のカメラ。時刻（ミリ秒）→ [x,y,z, 見る x,y,z, 画角, かたむき（度）] */
const wave = (t, s) => Math.sin(t * 1.31 + s) * 0.5 + Math.sin(t * 2.17 + s * 1.7) * 0.3 + Math.sin(t * 4.03 + s * 2.3) * 0.2
const rnd = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return (x - Math.floor(x)) * 2 - 1 }
/** なめらかなでたらめ（1 秒に hz 回） */
const jolt = (t, hz, s) => { const u = t * hz, i = Math.floor(u), f = u - i, k = f * f * (3 - 2 * f); return rnd(i + s * 17.3) * (1 - k) + rnd(i + 1 + s * 17.3) * k }
export const EASE = {
  line: (x) => x, in: (x) => x * x, in3: (x) => x ** 3, out: (x) => 1 - (1 - x) ** 2, out3: (x) => 1 - (1 - x) ** 3, out5: (x) => 1 - (1 - x) ** 5, io: (x) => x * x * (3 - 2 * x),
}
/**
 * keys：[[ms, x,y,z, tx,ty,tz, fov, roll], …]。2 点なら ease、3 点以上は通る曲線
 * hand：手持ちのゆれ（1 で目線が 3 cm くらい）　shake：[[ms, 強さ, 長さ ms], …]
 */
export function cam(keys, { ease = 'io', hand = 0.35, shake = [], seed = 0 } = {}) {
  const K = keys.map(([ms, x, y, z, a, b, c, fov = 50, roll = 0]) => ({ ms, v: [x, y, z, a, b, c, fov, roll] }))
  const at = (t) => {
    if (K.length === 1 || t <= K[0].ms) { if (t <= K[0].ms || K.length === 1) return K[0].v }
    if (t >= K[K.length - 1].ms) return K[K.length - 1].v
    let i = 0; while (i < K.length - 2 && t >= K[i + 1].ms) i++
    const p = K[i], q = K[i + 1], u = (t - p.ms) / (q.ms - p.ms)
    if (K.length === 2) { const k = (EASE[ease] ?? EASE.io)(u); return p.v.map((a, j) => a + (q.v[j] - a) * k) }
    const o = K[i - 1], r = K[i + 2], d = q.ms - p.ms
    return p.v.map((a, j) => {
      const b = q.v[j], m0 = o ? ((b - o.v[j]) / (q.ms - o.ms)) * d : 0, m1 = r ? ((r.v[j] - a) / (r.ms - p.ms)) * d : 0, u2 = u * u, u3 = u2 * u
      return (2 * u3 - 3 * u2 + 1) * a + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * b + (u3 - u2) * m1
    })
  }
  return (t) => {
    const p = [...at(t)], s = t / 1000, dist = Math.hypot(p[3] - p[0], p[4] - p[1], p[5] - p[2]), h = hand * 0.03
    p[0] += wave(s, seed + 1) * h; p[1] += wave(s, seed + 2) * h * 0.8; p[2] += wave(s, seed + 3) * h
    for (let j = 0; j < 3; j++) p[3 + j] += wave(s, seed + 5 + j) * h * 0.16 * dist
    p[7] += wave(s, seed + 9) * hand * 0.35
    for (const [ms, amp, len = 420] of shake) {
      if (t < ms) continue
      const e = amp * Math.exp((-3.2 * (t - ms)) / len); if (e < 0.002) continue
      const f = (n) => jolt(s, 17, n + seed) * e
      p[3] += f(1) * dist * 0.03; p[4] += f(2) * dist * 0.045; p[5] += f(3) * dist * 0.02
      p[0] += f(4) * 0.05; p[1] += f(5) * 0.07; p[7] += f(6) * 1.6
    }
    return p
  }
}
