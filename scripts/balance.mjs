// 試合の計算（バランス・シミュレーター v0.3）。design/balance.json の数字で、人数と難易度ごとに
// 「鍵ごとにかかる時間・倒すまで・残り時間」を出す。数字を直したら、これを回して目標に合うか見る。
//   node scripts/balance.mjs          … 一覧
//   node scripts/balance.mjs trace    … 標準4人・正式版の1試合を 15 秒ごとに表示
//   node scripts/balance.mjs nometa   … 4人で「だれも監視室に行かない」とどうなるか
// 見こみの計算（期待値）。人の置き方は staffing、カードは standardCards の通り。v0.2 は balance-v0.2.mjs。
//
// 物語から決まる決まりごと（story.md）：
//   幕1 受付系 → 幕2 判断系 → 幕3 監視系（それぞれ半分まで）→ 幕4 自由（残りを好きな順に）→ 幕5 全員の同意
//   内部層へは監視室でポートを開けないと入れない。監視系を取り返すとポートは開いたまま。
//   潜っている人の抜け殻は放置キックされる。受付系を取り返すと放置キックは止む。
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const B = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'design', 'balance.json'), 'utf8'))
const MODE = process.argv[2] ?? ''
const L = B.layers
const KEYS = ['gate', 'core', 'eye']
const LAYER_OF = { gate: 'real', core: 'inner', eye: 'meta' }

const keyMax = (k, n, diff) => {
  const K = B.keys[k]
  return K.base * (1 + K.perExtra * Math.min(n - 1, 3) + (K.perExtra5 ?? K.perExtra) * Math.max(0, n - 4)) * B.difficulty[diff].hp
}

/** 人数 n の、層ごとの人の割り当て：[{card, layer, share}] */
function assign(n, noMeta = false) {
  const cards = B.standardCards[n]
  const s = { ...B.staffing[n] }
  if (noMeta) {
    s.inner += s.meta
    s.meta = 0
  }
  const left = cards.map((c) => ({ card: c, cap: 1 }))
  const out = []
  const fill = (layer, need, order) => {
    for (const it of order(left)) {
      if (need <= 1e-9) break
      const take = Math.min(it.cap, need)
      if (take <= 0) continue
      it.cap -= take
      need -= take
      out.push({ card: it.card, layer, share: take })
    }
  }
  const byDps = (xs) => [...xs].sort((a, b) => B.cards[b.card].dps - B.cards[a.card].dps)
  const byTask = (xs) => [...xs].sort((a, b) => B.cards[b.card].task - B.cards[a.card].task)
  fill('inner', s.inner, byDps)
  fill('meta', s.meta, byTask)
  fill('real', s.real, byDps)
  return out
}

/** 1人のときの順番（秒）：幕ごとに回る層が変わる */
function soloCycle(act, keysLeft) {
  if (act === 1) return [['real', 1]]
  if (act === 2) return [['meta', B.layers.meta.portOpenS + 2], ['inner', L.inner.stayS]]
  if (act === 3) return [['meta', 1]]
  return B.staffing['1'].cycle.filter(([layer]) => keysLeft[layer])
}

function simulate(n, diff, opt = {}) {
  const p = B.timing.successRate[diff]
  const max = Object.fromEntries(KEYS.map((k) => [k, keyMax(k, n, diff)]))
  const left = { ...max }
  const done = { gate: false, core: false, eye: false }
  const staff = n === 1 ? null : assign(n, opt.noMeta)
  let clock = B.difficulty[diff].limitS
  let t = 0, act = 1, actT = -B.timing.introS, tries = 0
  const firstAt = {}
  const lines = []
  const dt = 0.1

  /** いまの幕で、各鍵が毎秒どれだけ減るか */
  function rates() {
    const r = { gate: 0, core: 0, eye: 0 }
    const open = (k) => (act === 1 ? k === 'gate' : act === 2 ? k === 'core' : act === 3 ? k === 'eye' : act === 4 ? !done[k] : false)
    // 内部層の使える割合：ポートを開ける手間と移動、放置キック
    const portReady = done.eye || (staff ? staff.some((s) => s.layer === 'meta') : true)
    const realGuard = done.gate ? 1 : staff ? Math.min(1, staff.filter((s) => s.layer === 'real').reduce((a, s) => a + s.share, 0)) : 0.9
    const guard = done.gate ? 1 : 1 - (1 - p * realGuard) * 0.3
    const innerFrac = portReady ? (L.inner.stayS / (L.inner.stayS + 2 * L.moveS + (done.eye ? 0 : L.meta.portOpenS))) * guard : 0
    const add = (layer, card, share) => {
      const c = B.cards[card]
      if (layer === 'real' && open('gate')) r.gate += c.dps * L.real.uptime * share
      if (layer === 'inner' && open('core')) r.core += c.dps * L.inner.uptime * L.inner.dpsMul * (c.innerMul ?? 1) * innerFrac * share
      if (layer === 'meta' && open('eye')) r.eye += (c.task / L.meta.taskS) * p * share
    }
    if (staff) {
      // 幕1 は全員が広場、幕2・3 は表の通りに分かれる（担当の鍵が閉じている層の人は、ほかの層を手伝う）
      // 幕3 は監視室の席（seats）に、作業の速い人から入る
      if (act === 3) {
        const seat = [...staff].sort((a, b) => B.cards[b.card].task - B.cards[a.card].task)
        let seats = L.meta.seats
        const byCard = new Map()
        for (const s of seat) byCard.set(s.card, (byCard.get(s.card) ?? 0) + s.share)
        for (const [card, share] of [...byCard.entries()].sort((a, b) => B.cards[b[0]].task - B.cards[a[0]].task)) {
          const take = Math.min(share, seats)
          seats -= take
          if (take > 0) add('meta', card, take)
        }
        return r
      }
      for (const s of staff) {
        if (act === 1) add('real', s.card, s.share)
        else if (act === 2 && s.layer === 'real' && !done.gate) add('real', s.card, 0) // 抜け殻を守る
        else if (act === 4 && done[Object.keys(LAYER_OF).find((k) => LAYER_OF[k] === s.layer)]) {
          // 担当の鍵を取り返した人は、残っている鍵の層へ
          const rest = KEYS.filter((k) => !done[k])
          for (const k of rest) add(LAYER_OF[k], s.card, s.share / rest.length)
        } else add(s.layer, s.card, s.share)
      }
    } else {
      const keysLeft = { real: !done.gate, inner: !done.core, meta: !done.eye }
      const cyc = soloCycle(act, keysLeft)
      const total = cyc.reduce((a, [, s]) => a + s, 0) + (cyc.length > 1 ? cyc.length * L.moveS : 0)
      for (const [layer, s] of cyc) {
        const share = s / total
        if (layer === 'inner') {
          // 1人のときは、潜っている間ポートは開いたまま、抜け殻は旧型 bot が守る
          if (open('core')) r.core += B.cards.user.dps * L.inner.uptime * L.inner.dpsMul * share * (done.gate ? 1 : 1 - (1 - 0.9) * 0.3)
        } else add(layer, 'user', share)
      }
    }
    return r
  }

  while (clock > 0 && t < 3600) {
    t += dt
    actT += dt
    clock -= dt * (act === 5 ? B.timing.finalClockRate : 1)
    if (actT < 0) continue
    if (act === 5) {
      const every = B.timing.consentEveryS
      if (Math.floor(actT / every) > Math.floor((actT - dt) / every)) {
        if (Math.floor((tries + 1) * p) > Math.floor(tries * p)) return { n, max, ttk: t, remain: clock, won: true, firstAt, lines }
        tries++
      }
      continue
    }
    const r = rates()
    for (const k of KEYS) {
      if (done[k]) continue
      const floor = act <= 3 ? max[k] * B.keys.half : 0
      left[k] = Math.max(floor, left[k] - r[k] * dt)
      if (left[k] <= 0 && !done[k]) {
        done[k] = true
        firstAt[k] = t
      }
    }
    const target = act === 1 ? 'gate' : act === 2 ? 'core' : act === 3 ? 'eye' : null
    if (target && left[target] <= max[target] * B.keys.half + 1e-9) {
      firstAt[`act${act}`] = t
      act++
      actT = -B.timing.actGapS
    } else if (act === 4 && KEYS.every((k) => done[k])) {
      firstAt.act4 = t
      act = 5
      actT = -B.timing.actGapS
      tries = 0
    }
    if (MODE === 'trace' && Math.abs(t % 15) < dt / 2)
      lines.push(`  ${String(Math.round(t)).padStart(3)}秒 幕${act}  受付系 ${Math.ceil(left.gate)}/${Math.round(max.gate)}  判断系 ${Math.ceil(left.core)}/${Math.round(max.core)}  監視系 ${left.eye.toFixed(1)}/${max.eye.toFixed(1)}  停止まで ${Math.round(clock)}秒`)
  }
  return { n, max, ttk: t, remain: Math.max(0, clock), won: false, firstAt, lines }
}

const mmss = (s) => {
  const r = Math.round(s)
  return `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}`
}
const acts = (f) => ['act1', 'act2', 'act3', 'act4'].map((k) => (f[k] ? mmss(f[k]) : '—')).join(' / ')

if (MODE === 'trace' || MODE === 'nometa') {
  const r = simulate(4, 'normal', { noMeta: MODE === 'nometa' })
  if (MODE === 'trace') console.log(r.lines.join('\n'))
  console.log(`${MODE === 'nometa' ? '4人・だれも監視室に行かない' : '標準4人・正式版'}：${r.won ? '勝ち' : '負け'} ${mmss(r.ttk)}、のこり ${mmss(r.remain)}　幕の終わり ${acts(r.firstAt)}`)
  process.exit(0)
}

console.log(`目標（正式版）：1人 ${mmss(B.target.solo)}／標準4人 ${mmss(B.target.standard)}`)
console.log('幕の終わり＝ 幕1 受付系 / 幕2 判断系 / 幕3 監視系 / 幕4 自由\n')
for (const diff of Object.keys(B.difficulty).filter((k) => !k.startsWith('_'))) {
  console.log(`■ ${B.difficulty[diff].name}（制限 ${mmss(B.difficulty[diff].limitS)}・成功率 ${B.timing.successRate[diff]}）`)
  for (const n of [1, 2, 3, 4, 8]) {
    const r = simulate(n, diff)
    const cards = B.standardCards[n].map((c) => B.cards[c].name).join('・')
    console.log(`  ${String(n).padStart(2)}人  ${r.won ? '勝ち' : '負け'} ${mmss(r.ttk)}  のこり ${mmss(r.remain)}  幕の終わり ${acts(r.firstAt)}　（${cards}）`)
  }
}
