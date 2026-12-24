/**
 * PV 用の明かり。会場はほとんどが光を受けない材質なので、アバターだけに効く光をシェーダーへ直接足す。
 * three の明かりを増やさないので、巨獣や床の見え方は変わらない。
 */
import { Color, Vector3, type Camera, type Object3D, type ShaderMaterial } from 'three'

export interface Look {
  /** 主な光の色・強さ・来る向き（世界の座標） */
  key: string; keyI: number; keyDir: [number, number, number]
  /** 上と床からの回りこみ */
  sky: string; skyI: number; ground: string; groundI: number
  /** ふちの光。A＝巨獣の側から、B＝反対の横から */
  rimA: string; rimAI: number; rimADir: [number, number, number]
  rimB: string; rimBI: number; rimBDir: [number, number, number]
}
export const LOOKS: Record<string, Look> = {
  arena: { key: '#fff4ea', keyI: 0.62, keyDir: [-0.45, 0.75, 0.55], sky: '#a9c4ff', skyI: 0.42, ground: '#4a6cff', groundI: 0.24, rimA: '#ff9a4a', rimAI: 0.95, rimADir: [0.25, 0.45, -1], rimB: '#5fb4ff', rimBI: 0.75, rimBDir: [-1, 0.35, -0.15] },
  magma: { key: '#ffe9d6', keyI: 0.58, keyDir: [-0.45, 0.75, 0.55], sky: '#ffb48a', skyI: 0.34, ground: '#ff5a1e', groundI: 0.42, rimA: '#ff7a24', rimAI: 1.35, rimADir: [0.2, 0.3, -1], rimB: '#ffc46a', rimBI: 0.7, rimBDir: [-1, 0.2, -0.1] },
  frost: { key: '#f2fbff', keyI: 0.62, keyDir: [-0.45, 0.8, 0.5], sky: '#a8e4ff', skyI: 0.46, ground: '#7fd4ff', groundI: 0.36, rimA: '#c8f4ff', rimAI: 1.15, rimADir: [0.2, 0.4, -1], rimB: '#74b8ff', rimBI: 0.8, rimBDir: [-1, 0.3, -0.1] },
  storm: { key: '#f4efff', keyI: 0.56, keyDir: [-0.4, 0.85, 0.45], sky: '#a99cff', skyI: 0.40, ground: '#6a4cff', groundI: 0.28, rimA: '#ffe27a', rimAI: 1.15, rimADir: [0.2, 0.5, -1], rimB: '#a884ff', rimBI: 0.9, rimBDir: [-1, 0.3, -0.1] },
  danger: { key: '#ffe4dc', keyI: 0.52, keyDir: [-0.45, 0.75, 0.55], sky: '#c4a6ff', skyI: 0.32, ground: '#ff2a2a', groundI: 0.62, rimA: '#ff4a2e', rimAI: 1.3, rimADir: [0.2, 0.2, -1], rimB: '#6a9cff', rimBI: 0.7, rimBDir: [-1, 0.3, -0.1] },
  flash: { key: '#ffffff', keyI: 0.7, keyDir: [0.1, 0.4, -1], sky: '#ffffff', skyI: 0.5, ground: '#ffe0b0', groundI: 0.5, rimA: '#ffffff', rimAI: 2.2, rimADir: [0, 0.3, -1], rimB: '#ffd9a0', rimBI: 1.2, rimBDir: [-1, 0.2, -0.3] },
}

const v = (x = 0, y = 0, z = 0) => ({ value: new Vector3(x, y, z) }), c = () => ({ value: new Color(0, 0, 0) })
/** 全員で共有する値 */
const shared = { pvKey: c(), pvKeyDir: v(), pvSky: c(), pvGround: c(), pvUp: v(), pvRimA: c(), pvRimADir: v(), pvRimB: c(), pvRimBDir: v() }
const now: Look = { ...LOOKS.arena }

/** 名前か、変えたい値だけを渡す */
export function setLook(l: string | Partial<Look>) { Object.assign(now, typeof l === 'string' ? LOOKS[l] ?? LOOKS.arena : l); return { ...now } }

export function aimLights(camera: Camera) {
  const m = camera.matrixWorldInverse.copy(camera.matrixWorld).invert()
  const put = (u: { value: Color }, hex: string, k: number) => u.value.set(hex).multiplyScalar(k)
  const aim = (u: { value: Vector3 }, d: readonly number[]) => u.value.set(d[0], d[1], d[2]).transformDirection(m)
  put(shared.pvKey, now.key, now.keyI); put(shared.pvSky, now.sky, now.skyI); put(shared.pvGround, now.ground, now.groundI)
  put(shared.pvRimA, now.rimA, now.rimAI); put(shared.pvRimB, now.rimB, now.rimBI)
  aim(shared.pvKeyDir, now.keyDir); aim(shared.pvRimADir, now.rimADir); aim(shared.pvRimBDir, now.rimBDir); aim(shared.pvUp, [0, 1, 0])
}

/** 1 体ぶんの、手元の光（撃った光が体を照らす）と、ゼリーのつや（0〜1） */
export interface Flash { pvFlash: { value: Color }; pvFlashPos: { value: Vector3 }; pvGel: { value: number } }
export const newFlash = (gel = 0): Flash => ({ pvFlash: c(), pvFlashPos: v(), pvGel: { value: gel } })

const HEAD = /* glsl */`
uniform vec3 pvKey, pvKeyDir, pvSky, pvGround, pvUp, pvRimA, pvRimADir, pvRimB, pvRimBDir, pvFlash, pvFlashPos;
uniform float pvGel;
vec3 pvLit(const in MToonMaterial m, const in vec3 n, const in vec3 v, const in vec3 p) {
  float s = smoothstep(-0.10, 0.30, dot(n, pvKeyDir) + m.shadingShift * 0.5);
  vec3 c = mix(mix(m.shadeColor, m.diffuseColor, 0.35) * 0.62, m.diffuseColor, s) * pvKey;
  c += m.diffuseColor * mix(pvGround, pvSky, 0.5 + 0.5 * dot(n, pvUp));
  float f = 1.0 - clamp(dot(n, v), 0.0, 1.0);
  vec3 body = 0.30 + 0.70 * m.diffuseColor;
  c += body * pvRimA * smoothstep(0.42, 0.95, f) * smoothstep(-0.30, 0.55, dot(n, pvRimADir));
  c += body * pvRimB * smoothstep(0.42, 0.95, f) * smoothstep(-0.10, 0.70, dot(n, pvRimBDir));
  vec3 l = pvFlashPos - p; float d = dot(l, l); l *= inversesqrt(max(d, 1e-4));
  c += (0.10 + 0.90 * m.diffuseColor) * pvFlash * (0.30 + 0.70 * max(dot(n, l), 0.0)) / (1.0 + 1.4 * d);
  // ゼリー：光の反対側が内から明るく、てっぺんの近くに白いつやが出る
  c += pvGel * m.diffuseColor * (0.10 + 0.42 * smoothstep(0.30, -0.85, dot(n, pvKeyDir))) * (pvKey + pvSky);
  c += pvGel * smoothstep(0.955, 0.985, dot(n, normalize(pvKeyDir + v))) * 0.75;
  return c;
}
void main() {`
const FROM = 'vec3 col = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;'

/** MToon の光の計算を PV 用に入れかえる */
export function relight(root: Object3D, flash: Flash) {
  const done = new Set<ShaderMaterial>()
  root.traverse((o) => {
    const mats = (o as unknown as { material?: ShaderMaterial | ShaderMaterial[] }).material
    for (const m of Array.isArray(mats) ? mats : mats ? [mats] : []) {
      if (done.has(m) || !(m as unknown as { isMToonMaterial?: boolean }).isMToonMaterial) continue
      done.add(m)
      Object.assign(m.uniforms, shared, flash)
      m.toneMapped = false
      const before = m.onBeforeCompile, key = m.customProgramCacheKey
      m.customProgramCacheKey = () => key.call(m) + ':pv'
      m.onBeforeCompile = (shader, gl) => {
        before.call(m, shader, gl)
        if (!shader.fragmentShader.includes(FROM)) throw new Error('PV の明かり：MToon のシェーダーの形が変わっている')
        shader.fragmentShader = shader.fragmentShader.replace('void main() {', HEAD)
          .replace(FROM, 'vec3 col = pvLit(material, normal, normalize(vViewPosition), -vViewPosition); reflectedLight.directSpecular = (pvKey + pvSky) * PI;')
      }
      m.needsUpdate = true
    }
  })
  return done.size
}
