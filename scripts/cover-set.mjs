/** 表紙の場面。ロビーの題字の看板を、巨獣が上からのぞき、左右から 2 人が立ち向かう。前では受付AIが「安定」の紙を掲げている。
 *  撮影のときだけ、姿勢・明かり・看板の絵を差しかえる（本編のコードは変えない）。使うのは cover-shot.mjs */
import { GROUPS } from './pv9/shots.mjs'

/** 看板の絵。言葉は、ロビーの壁の看板と同じ。小さい表示でも読めるように、題字を大きく描き直す */
export const sign = {
  x: 140, y: 480, tall: 1.27, big: 438, small: 380,
  glitch: [[318, 50, 30], [610, 30, 16]], // 「障害」の、横にずれる帯 [上, 高さ, ずれ]
  tags: { x: 1390, y: 868, size: 134 },
  shade: [[-0.6, 3.75, 700, 380, 0.88]], // あごの影 [x, y, 幅, 高さ, 濃さ]
  tips: [[1.57, 3.86, 5], [1.13, 3.5, 31], [-3.56, 3.48, 7], [-4.09, 3.84, 19]], // 爪の先のひびと影 [x, y, 種]
}
/** 画面の右上に立つ柱と、受付AI の帽子の横の光の線（会場の部品の位置） */
const trim = [[-7.94, 3.3, 21.75], [-7.9, 4.8, 21.75], [-7.94, 3.3, 23.55], [-7.9, 4.8, 23.55], [-6.67, 3.25, 23.95]]
export const scene = {
  cam: [-0.75, 1.5, 15.9, -1.32, 3.52, 23.6, 51, 2],
  beast: {
    at: [-1.2, -1.63, 25.45], scale: 1.4, head: 1.5, // 頭だけ大きくして、小さい表示でも顔が分かるようにする
    left: [-3.95, 4.88, 23.76], right: [1.55, 4.9, 23.76], // 爪をかける所（世界の座標）
    // 体の揺れが残らないように、全部の値を決める（残すと、撮るたびに目の位置が変わる）
    pose: { px: 0, py: 0.894, pz: -0.03, pyaw: 0, proll: 0, ayaw: 0, aroll: 0, cyaw: 0, croll: 0, nroll: 0, ppitch: 0.12, apitch: 0.26, cpitch: 0.26, npitch: -0.3, hpitch: 0.3, hyaw: -0.34, nyaw: -0.2, hroll: 0.26, jaw: 0, elx: 0.6, ely: 0.6, elz: -1, erx: -0.6, ery: 0.6, erz: -1, wfl: 0.5, wfr: 0.5, twl: 1.15, twr: 1.15 },
    light: { eye: 10, heat: 0.85, mouth: 0.3, glow: 0 }, // 割れ目と口は、白くとばさず、だいだいに
  },
  rocks: [[1.6, 4.72, 23.44, 0.16], [1.16, 4.42, 23.44, 0.16], [-3.59, 4.4, 23.44, 0.16], [-4.06, 4.7, 23.44, 0.16], [1.39, 4.05, 23.44, 0.13], [-3.93, 3.98, 23.44, 0.15]], // 爪の根もとの岩 [x, y, z, 大きさ]
  host: { at: [-3.2, 0.6, 19.5], yaw: 0.05, hands: [[-3.55, 1.53, 2.45, 0.1, 0.3, -0.5], [-0.25, 1.68, 2.45, 0.1, -0.3, 0.5]] },
  paper: { at: [-1.9, 2.06, 2.3], scale: 0.34, tilt: 0.1 }, // 受付AI から見た位置
  // 戦っている 2 人。t は動きの頭からの時間（ミリ秒）、shot は光を当てる所と、何ミリ秒前に放ったか、大きさ
  party: {
    human: { at: [3.0, 3.3, 22.3], yaw: 2.6, scale: 1.15, clip: 'whirl', t: 30 }, // 前足へ跳びかかる剣士
    cat: { at: [-7.45, 3.93, 23.9], yaw: -0.95, scale: 1.95, card: 'monitor', clip: 'cast', t: 265, shot: [[-2.75, 5.35, 23.4], 125, 0.85] }, // 壁の上から魔法を撃つ鏡餅
  },
  lights: [
    ['key', 'SpotLight', '#eef2ff', 3.6, [5.5, 8.5, 15], [-0.4, 5.8, 24], 0.42],
    ['under', 'SpotLight', '#ffb070', 2.6, [-2.5, 2.2, 17.5], [-0.4, 5.4, 24], 0.34],
    ['rimL', 'DirectionalLight', '#ff7a3c', 9, [8, 9, 34], [0, 5, 25]],
    ['rimR', 'DirectionalLight', '#ff5a3c', 7, [-9, 7, 33], [0, 5, 25]],
  ],
  glow: { at: [-0.9, 6.4, 28.5], size: [17, 11], color: '#ff5a5a', power: 0.5 }, // 巨獣のうしろの赤み
}

/** ページの中に、撮影のための道具を置く */
function install() {
  return (async () => {
    const { Rig } = await import('/src/raid/beast/rig.ts'), { KaijuActor } = await import('/src/raid/beast/actor.ts')
    // three は、ワールドと同じ物を使う
    const T = await import((await (await fetch('/src/pv/set.ts')).text()).match(/from "([^"]*deps\/three\.js[^"]*)"/)[1]), scene = window.__raid.scene
    const tool = (window.__cover = { pose: null, head: 1, actor: null, T })
    // 解析の魔眼の着弾で出る、横一列の目盛りは、止め絵では何か分からないので描かない
    const G = window.__cast.troupe.glow, cube = G.cube; G.cube = function (p, q, x, y, z, ...a) { if (y !== z || Math.abs(x / y - 3.2) > 1e-6) cube.call(this, p, q, x, y, z, ...a) }
    const solve = Rig.prototype.solve, drive = KaijuActor.prototype.drive
    Rig.prototype.solve = function (p, ...a) {
      tool.pose?.(p); solve.call(this, p, ...a)
      if (tool.head === 1) return
      const h = this.matrix('head').elements, k = tool.head
      for (const n of ['head', 'jaw']) { const e = this.matrix(n).elements; for (let i = 0; i < 12; i++) e[i] *= k; if (n === 'jaw') for (let i = 12; i < 15; i++) e[i] = h[i] + (e[i] - h[i]) * k }
    }
    KaijuActor.prototype.drive = function (...a) { tool.actor = this; return drive.apply(this, a) }
    // 会場のほとんどは光を受けない材質なので、この明かりは巨獣と受付AI にだけ効く
    const on = {}
    tool.light = (list) => { for (const [id, kind, color, power, from, to, angle = 0.4] of list) {
      const l = (on[id] ??= (() => { const x = new T[kind](color, power); x.decay = 0; x.penumbra = 0.6; x.castShadow = false; scene.add(x, x.target); return x })())
      l.color.set(color); l.intensity = power; l.position.set(...from); l.target.position.set(...to); if (l.isSpotLight) l.angle = angle
    } }
    tool.trim = (points) => scene.traverse((o) => {
      if (!o.isInstancedMesh) return
      const m = new T.Matrix4(), p = new T.Vector3(), q = new T.Vector3()
      for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); p.setFromMatrixPosition(m).applyMatrix4(o.matrixWorld); if (points.some((v) => p.distanceTo(q.set(...v)) < 0.06)) { o.setMatrixAt(i, m.makeScale(0, 0, 0)); o.instanceMatrix.needsUpdate = true } }
    })
    const stones = []
    tool.rocks = (list) => list.forEach(([x, y, z, size], i) => {
      const m = (stones[i] ??= (() => { const k = new T.Mesh(new T.IcosahedronGeometry(1, 1), new T.MeshStandardMaterial({ color: '#5a4a48', roughness: 0.9, flatShading: true })); const p = k.geometry.attributes.position, hash = (v) => { const n = Math.sin(v) * 43758.5453; return n - Math.floor(n) }; for (let j = 0; j < p.count; j++) { const f = 0.82 + 0.3 * hash(Math.round(p.getX(j) * 50) * 1.7 + Math.round(p.getY(j) * 50) * 3.1 + Math.round(p.getZ(j) * 50) * 5.3 + i); p.setXYZ(j, p.getX(j) * f, p.getY(j) * f, p.getZ(j) * f) } k.geometry.computeVertexNormals(); scene.add(k); return k })())
      m.position.set(x, y, z); m.scale.set(size * 1.15, size * 0.8, size); m.rotation.set(0.3 * i, i, 0.2 * i)
    })
    let glow = null
    tool.glow = ({ at, size, color, power }) => {
      if (!glow) {
        const c = document.createElement('canvas'); c.width = c.height = 512
        const x = c.getContext('2d'), f = x.createRadialGradient(256, 256, 20, 256, 256, 256)
        for (const [k, a] of [[0, 1], [0.35, 0.46], [0.7, 0.1], [1, 0]]) f.addColorStop(k, `rgba(255,255,255,${a})`)
        x.fillStyle = f; x.fillRect(0, 0, 512, 512)
        glow = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: new T.CanvasTexture(c), transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, toneMapped: false })); scene.add(glow)
      }
      glow.position.set(...at); glow.scale.set(...size, 1); glow.material.color.set(color).multiplyScalar(power)
    }
    tool.sign = (o) => {
      const W = 3072, H = 960, FONT = '"Noto Sans JP", "Yu Gothic UI", sans-serif', wide = 9.7, high = 3.03, top = 3.935
      const make = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return [c, c.getContext('2d')] }
      const rand = (i) => { const v = Math.sin(i * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v) }, px = (x) => (-x / wide + 0.5) * W, py = (y) => ((top - y) / high) * H
      const [c, g] = make()
      // 地：紺から赤紫へ。横の線は、まん中で途切れる
      const bg = g.createLinearGradient(0, 0, W, 0); bg.addColorStop(0, '#0d2450'); bg.addColorStop(0.5, '#191a4c'); bg.addColorStop(1, '#451240'); g.fillStyle = bg; g.fillRect(0, 0, W, H)
      const line = (color, x0, x1, y) => { g.strokeStyle = color; g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke() }
      for (let i = 0; i < 34; i++) { const y = H * (0.05 + 0.028 * i), cut = W * (0.3 + 0.42 * Math.abs(Math.sin(i * 2.7))); g.lineWidth = 3 + 4 * Math.abs(Math.sin(i * 1.9)); line('rgba(98,214,255,.17)', 0, cut, y); line('rgba(255,98,128,.2)', cut + 45 + 130 * Math.abs(Math.sin(i * 5.1)), W, y) }
      for (const [x, y, rx, ry, k] of o.shade) { g.save(); g.translate(px(x), py(y)); g.scale(rx, ry); const f = g.createRadialGradient(0, 0, 0.05, 0, 0, 1); f.addColorStop(0, `rgba(3,5,18,${k})`); f.addColorStop(1, 'rgba(3,5,18,0)'); g.fillStyle = f; g.fillRect(-1, -1, 2, 2); g.restore() }
      for (const [x, y, seed] of o.tips) {
        const X0 = px(x), Y0 = py(y), f = g.createRadialGradient(X0, Y0 + 14, 0, X0, Y0 + 14, 110); f.addColorStop(0, 'rgba(1,2,10,.95)'); f.addColorStop(0.3, 'rgba(2,3,14,.6)'); f.addColorStop(1, 'rgba(2,3,14,0)'); g.fillStyle = f; g.fillRect(X0 - 130, Y0 - 120, 260, 270)
        for (let i = 0; i < 6; i++) {
          let a = Math.PI * (0.02 + 0.96 * ((i + rand(seed + i)) / 6)), X = X0, Y = Y0; const n = 3 + Math.floor(rand(seed + i * 3) * 3), len = 80 + 90 * rand(seed + i * 11), pts = [[X, Y]]
          for (let j = 0; j < n; j++) { a += (rand(seed + i * 7 + j) - 0.5) * 0.9; const d = (len / n) * (0.7 + 0.7 * rand(seed + i * 5 + j)); X += Math.cos(a) * d; Y += Math.sin(a) * d; pts.push([X, Y]) }
          g.lineCap = g.lineJoin = 'round'
          for (const [w, color, d] of [[24, 'rgba(1,2,12,.96)', 0], [5, 'rgba(150,205,245,.42)', 10]]) { g.strokeStyle = color; for (let j = 0; j < n; j++) { g.lineWidth = w * (1 - j / (n + 0.4)); g.beginPath(); g.moveTo(pts[j][0] + d, pts[j][1] + d); g.lineTo(pts[j + 1][0] + d, pts[j + 1][1] + d); g.stroke() } }
        }
      }
      // 題字：上が明るく下が濃い塗り、太いふち、右下への厚み。語ごとに描いて、「障害」だけ帯をずらす
      const words = [['接続', o.big, ['#f4ffff', '#8df4ff', '#35c3f2'], -14], ['障害', o.big, ['#ffe3da', '#ff6f70', '#ee2746'], -14], ['レイド', o.small, ['#ffffff', '#ffffff', '#b9cdf5'], -44]]
      let next = o.x
      for (const [w, size, col, gap] of words) {
        const from = next, write = (g, flat) => {
          let x = from; g.save(); g.translate(0, o.y); g.scale(1, o.tall); g.textBaseline = 'middle'; g.lineJoin = 'round'; g.font = `900 ${size}px ${FONT}`
          for (const ch of w) {
            if (flat) { g.fillStyle = flat; g.fillText(ch, x, 0) } else {
              g.strokeStyle = '#050a20'; g.lineWidth = 40; for (let i = 18; i >= 0; i -= 3) g.strokeText(ch, x + i, i / o.tall)
              const f = g.createLinearGradient(0, -size * 0.42, 0, size * 0.44); f.addColorStop(0, col[0]); f.addColorStop(0.46, col[1]); f.addColorStop(1, col[2]); g.fillStyle = f; g.fillText(ch, x, 0)
            }
            x += g.measureText(ch).width + gap
          }
          g.restore(); return x + 14
        }
        const [plain, a] = make(), [cut, b] = make(); next = write(a); b.drawImage(plain, 0, 0)
        if (w === '障害') {
          const tint = ['#35f0ff', '#ff2d55'].map((color) => { const [c, g] = make(); write(g, color); return c })
          for (const [y, h, d] of o.glitch) { b.clearRect(0, y, W, h); b.globalAlpha = 0.85; tint.forEach((c, i) => b.drawImage(c, 0, y, W, h, d + (i ? 16 : -16), y, W, h)); b.globalAlpha = 1; b.drawImage(plain, 0, y, W, h, d, y, W, h) }
        }
        g.drawImage(cut, 0, 0)
      }
      // 小さな言葉：「非公式ジョーク」は札にのせ、人数は字だけにする
      const { x, y, size } = o.tags, one = '非公式ジョーク', two = '1〜8人', pad = size * 0.34; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.font = `900 ${size}px ${FONT}`
      const wide1 = g.measureText(one).width + pad * 2; g.fillStyle = '#ffd36b'; g.beginPath(); g.roundRect(x, y - size * 0.68, wide1, size * 1.36, size * 0.16); g.fill(); g.fillStyle = '#17123c'; g.fillText(one, x + pad, y + size * 0.03)
      g.font = `900 ${size * 1.12}px ${FONT}`; g.strokeStyle = '#050a20'; g.lineWidth = 24; g.strokeText(two, x + wide1 + size * 0.32, y + size * 0.03); g.fillStyle = '#8dffe9'; g.fillText(two, x + wide1 + size * 0.32, y + size * 0.03)
      const map = new T.CanvasTexture(c); map.colorSpace = T.SRGBColorSpace; map.anisotropy = 16
      const m = (tool.board ??= new T.Mesh(new T.PlaneGeometry(wide, high), new T.MeshBasicMaterial({ toneMapped: false }))); m.material.map = map; m.material.needsUpdate = true; m.position.set(0, 2.42, 23.585); m.rotation.y = Math.PI; scene.add(m)
    }
  })()
}

export async function prep(r) {
  await GROUPS.title.prep(r)
  await r.ev(install); await r.ev(([a, b]) => { window.__cover.sign(a); window.__cover.trim(b) }, [sign, trim]); await r.skip(4)
}
export const make = (scene) => ({
  name: 'cover', lead: 10, n: 8,
  // 同意の案内・掲示板・装備の台・遺物・空の世界図は、題字のじゃまになるので外す
  hide: ['raid-lobby-consent', 'raid-lobby-board', 'raid-lobby-desks', 'raid-relic-user', 'world-graph', 'raid-held', 'raid-held-chip', 'raid-held-body'],
  setup: (r) => r.ev(() => { const c = window.__raid.clock; c.add(12600 - (c.now() % 12600) - 9000); window.__raid.hostAct.over = { talk: false, bow: 0, look: { x: -1.2, y: 1.55, z: 16.4 } } }),
  cast: (T) => ['human', 'cat', 'neo', 'bird'].flatMap((id) => {
    const v = scene.party[id]; if (!v) return [['set', id, { visible: false }]]
    const [x, y, z] = v.at, set = [['set', id, { x, y, z, yaw: v.yaw, scale: v.scale, visible: true, ...(v.card ? { card: v.card } : {}) }], ['play', id, v.clip, { at: T - v.t }]]
    return v.shot ? [...set, ['look', id, v.shot[0]], ['fire', id, { at: T + 233 - v.shot[1], to: v.shot[0], every: 5000, size: v.shot[2] }]] : set
  }),
  cam: () => scene.cam,
  stage: `(g, t, a, c, get) => {
    const { beast: B, host: H, paper: P, lights, glow, rocks } = ${JSON.stringify(scene)}, tool = window.__cover, b = get('plaza-beast'), h = get('raid-lobby-host'), p = window.__pt
    b.position.set(...B.at); b.rotation.set(0, Math.PI, 0); b.scale.setScalar(B.scale); tool.head = B.head
    // 世界の点を、巨獣の模型の座標に直す（爪を、看板のふちに合わせる）
    const to = (v) => { const q = b.position.clone().set(...v).sub(b.position).applyAxisAngle(b.up, -b.rotation.y).divideScalar(B.scale); return [q.x / 2.48, (q.y - 0.03) / 2.52, (q.z + 0.75) / 2.2] }
    const L = to(B.left), R = to(B.right)
    tool.pose = (q) => { Object.assign(q, B.pose); [q.hlx, q.hly, q.hlz] = L; [q.hrx, q.hry, q.hrz] = R }
    if (tool.actor) for (const [k, v] of Object.entries(B.light)) tool.actor.skin.lights[k].value = v
    const at = {}; h.traverse((o) => { if (o.geometry?.type === 'TorusGeometry') (at[o.getWorldPosition(b.position.clone()).toArray().map((x) => x.toFixed(2))] ??= []).push(o) })
    for (const ring of Object.values(at)) if (ring.length >= 8) ring.forEach((o) => (o.visible = false)) // うしろの光の輪は、照準に見えるので外す
    h.position.set(...H.at); h.rotation.y = Math.PI + H.yaw; h.updateMatrixWorld(true)
    const body = h.children[0], hands = body.children.filter((x) => x.isGroup && x.children[0]?.geometry && x.children.length === 2 && Math.abs(x.position.x) > 1).slice(-2)
    hands.forEach((m, i) => { const q = H.hands[i]; m.position.set(...q.slice(0, 3)); m.rotation.set(...q.slice(3, 6)) })
    p.root.visible = true; p.pose({ curl: 0.03 }); p.tapes.forEach((m) => (m.visible = false)); p.root.children[1].visible = false
    p.root.position.copy(body.localToWorld(b.position.clone().set(...P.at))); p.root.quaternion.copy(h.quaternion); p.root.rotateZ(P.tilt); p.root.scale.setScalar(P.scale)
    tool.light(lights); tool.glow(glow); tool.rocks(rocks)
  }`,
})
export const shot = make(scene)
