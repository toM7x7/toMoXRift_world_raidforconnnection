/**
 * 中身（データ）。ギミック・時間割・権限カードはここに書くだけで、エンジン（gimmicks.tsx・combat.tsx）が読んで動かす。
 * 数字の正本は design/balance.json。新しいギミックを足すときは GIMMICKS に1行、TIMELINE に1行。
 */
import balance from '../../design/balance.json'
import type { Kind } from './debuffs'
import type { Room } from './layout'
import type { NetworkShape } from './network'

export const B = balance

// ───────── 権限カード ─────────
export type CardId = 'defense' | 'exec' | 'remote' | 'monitor' | 'repair' | 'user'
export const CARD_IDS: CardId[] = ['defense', 'exec', 'remote', 'monitor', 'repair', 'user']
export interface CardKit {
  name: string
  bars: number
  dps: number
  task: number
  innerMul: number
  /** 頭の向きから左右60°。足元から相手の体の表面までの水平射程(m) */
  reach: number
  /** 仲間を見つめて体力を戻す（everyMs ごとに 1） */
  heal?: { everyMs: number; range: number; cone: number }
  /** 止められなかった大技・全権限BAN・空の技を受けたときに自動で盾（受けるダメージの倍率） */
  shield?: number
  /** 抜け殻を守る長さ（ms） */
  guardMs: number
  /** 偽ログが見破れる */
  seeFake?: boolean
  /** 起こすのにかかる秒 */
  reviveS: number
  color: string
  short: string
  /** 台に出す、役目のひとこと */
  role: string
}
const C = balance.cards
export const CARDS: Record<CardId, CardKit> = {
  defense: { name: C.defense.name, bars: C.defense.bars, dps: C.defense.dps, task: C.defense.task, innerMul: 1, reach: 12, shield: balance.player.shield.mul, guardMs: 10000, reviveS: 3, color: '#5aa0ff', short: '防', role: '大技のダメージを半分にする' },
  exec: { name: C.exec.name, bars: C.exec.bars, dps: C.exec.dps, task: C.exec.task, innerMul: C.exec.innerMul ?? 1, reach: 8, guardMs: 6000, reviveS: 3, color: '#ff6060', short: '実', role: '近づいて攻撃　いちばん強い' },
  remote: { name: C.remote.name, bars: C.remote.bars, dps: C.remote.dps, task: C.remote.task, innerMul: 1, reach: 30, guardMs: 6000, reviveS: 3, color: '#ffb040', short: 'リ', role: '遠くから攻撃できる' },
  monitor: { name: C.monitor.name, bars: C.monitor.bars, dps: C.monitor.dps, task: C.monitor.task, innerMul: 1, reach: 12, seeFake: true, guardMs: 6000, reviveS: 3, color: '#40e0c0', short: '監', role: '次の技が２秒早く分かる' },
  repair: { name: C.repair.name, bars: C.repair.bars, dps: C.repair.dps, task: C.repair.task, innerMul: 1, reach: 12, heal: { everyMs: 1500, range: 12, cone: 10 }, guardMs: 6000, reviveS: 1.5, color: '#7dffa8', short: '修', role: '見つめた仲間を回復する' },
  user: { name: C.user.name, bars: C.user.bars, dps: C.user.dps, task: C.user.task, innerMul: 1, reach: 16, guardMs: 6000, reviveS: 3, color: '#b78cff', short: '一', role: 'かたよりのない標準' },
}

// ───────── ギミック ─────────
export type Layer = Room | 'all'
export type Shape =
  | NetworkShape
  | { type: 'iceRing' | 'thunderCross' }
  /** 床の円。count 個（5 人以上は countAt5 個） */
  | { type: 'circle'; r: number; count?: number; countAt5?: number }
  /** まとめ役が1人選ぶ（random＝その層からくじ、nearest＝ボスにいちばん近い人） */
  | { type: 'target'; pick: 'random' | 'nearest' }
  /** その層の全員 */
  | { type: 'everyone' }
  /** 全員に円。ほかの人と重なると当たり */
  | { type: 'spread'; r: number }
  /** 2人を線で結ぶ（1人なら柱と）。len m より近いと当たり */
  | { type: 'pair'; len: number }
  /** 掃除線：奥から手前へ moveMs で床をなでる。gap m のすき間だけ当たらない */
  | { type: 'sweep'; gap: number; moveMs: number }
  /** 放置チェック：守られていない抜け殻の持ち主が当たり */
  | { type: 'shell' }
  /** 同時ジャンプ：合図のあいだに全員が跳ぶ（まとめ役が数える） */
  | { type: 'jump'; openMs: number }
  /** 詠唱：時間内に決まった量のダメージを入れると止まる。止められないと、その層の全員に hit */
  | { type: 'cast' }
  /** 床抜け：マスの一部が warnMs のあと openMs だけ消える（どのマスかは stage.ts） */
  | { type: 'tiles'; openMs: number }

export interface Effect {
  bars?: number
  debuff?: Kind
  ms?: number
  teleport?: 'lobby' | 'random'
  /** 特技と攻撃を止める（ms） */
  lock?: number
  /** 内部層から抜け殻へ戻す */
  eject?: boolean
}
export interface GimmickDef {
  id: string
  /** 画面に出す名前（nez-awas の告知） */
  name: string
  /** nez-awas のせりふ */
  say: string
  layer: Layer
  warnMs: number
  /** 難易度を上げても、床の反対側から移動できるだけの予告は残す */
  minWarnMs?: number
  shape: Shape
  /** 当たった人にかかる */
  hit: Effect
  /** self＝各自が自分の分を決める、leader＝まとめ役が結果を書く */
  judge?: 'self' | 'leader'
  /** この人数より少ないときは出さない */
  minN?: number
  /** 成功したときのごほうび（leader のとき） */
  reward?: 'win'
  /** 予告のあと、結果を見せる長さ（ms） */
  afterMs?: number
}

export const GIMMICKS: Record<string, GimmickDef> = {
  // 広場（現実層）
  iceRing: {id:'iceRing',name:'氷晶結界',say:'内側と外側が凍ります。水色の輪へ',layer:'arena',warnMs:4600,minWarnMs:4200,shape:{type:'iceRing'},hit:{bars:2,debuff:'slow',ms:2600},afterMs:1200},
  thunderCross: {id:'thunderCross',name:'十字落雷',say:'黄色い十字から離れてください',layer:'arena',warnMs:4200,minWarnMs:3600,shape:{type:'thunderCross'},hit:{bars:2,lock:2600},afterMs:1200},
  migration: { id: 'migration', name: 'インスタンス移行', say: 'インスタンスを緊急複製しました。巨獣に狙われていない○印へ退避してください', layer: 'arena', warnMs: 4600, minWarnMs: 4100, shape: { type: 'lane' }, hit: { bars: 2 } },
  bandwidth: { id: 'bandwidth', name: '帯域シェア', say: '皆さまの回線で負荷を分け合います。インスタンス B 中央の円へお集まりください', layer: 'arena', judge: 'leader', warnMs: 5700, minWarnMs: 4400, shape: { type: 'stack', x: 0, z: 1, r: 3.1, need: 3 }, hit: { bars: 3 }, afterMs: 2400 },
  stress: { id: 'stress', name: '負荷テスト', say: 'ただいま負荷テストを実施しております', layer: 'arena', warnMs: 3000, shape: { type: 'circle', r: 3.2, count: 1, countAt5: 2 }, hit: { bars: 2, debuff: 'slow', ms: 4000 } },
  freeze: { id: 'freeze', name: '応答なし', say: 'しばらくお待ちください', layer: 'arena', warnMs: 3000, shape: { type: 'circle', r: 3, count: 1 }, hit: { bars: 2, debuff: 'freeze', ms: 2500 } },
  kick: { id: 'kick', name: '強制切断', say: '接続を整理しております', layer: 'arena', warnMs: 4000, shape: { type: 'circle', r: 4.5, count: 1 }, hit: { bars: 5 } },
  spread: { id: 'spread', name: '同時接続制限', say: '同時接続数を制限しております', layer: 'arena', warnMs: 5000, minN: 2, shape: { type: 'spread', r: 1.6 }, hit: { bars: 1, debuff: 'slow', ms: 4000 } },
  shinsa: { id: 'shinsa', name: '審査中', say: 'ただいま審査中です', layer: 'arena', warnMs: 3000, shape: { type: 'target', pick: 'random' }, hit: { lock: 6000 } },
  yomikomi: { id: 'yomikomi', name: 'ワールド読み込み', say: 'ワールドを読み込んでいます', layer: 'arena', warnMs: 3000, shape: { type: 'target', pick: 'random' }, hit: { debuff: 'loading', ms: 5000 } },
  manin: { id: 'manin', name: 'インスタンス満員', say: 'インスタンスが満員です', layer: 'arena', warnMs: 3000, shape: { type: 'target', pick: 'random' }, hit: { teleport: 'lobby' } },
  portal: { id: 'portal', name: 'ポータル', say: 'ポータルが開きました', layer: 'arena', warnMs: 3500, shape: { type: 'circle', r: 2.5, count: 1 }, hit: { teleport: 'random' } },
  saiteki: { id: 'saiteki', name: 'アバター最適化', say: 'アバターを最適化しています', layer: 'arena', warnMs: 3000, shape: { type: 'circle', r: 3, count: 1 }, hit: { debuff: 'freeze', ms: 3000 } },
  afk: { id: 'afk', name: '放置チェック', say: '放置中のユーザーさまを整理しております', layer: 'arena', warnMs: 4000, shape: { type: 'shell' }, hit: { eject: true } },
  // ステージが変わったあと
  unload: { id: 'unload', name: '床抜け', say: '赤いマスの床が抜けます。残るマスへ', layer: 'arena', warnMs: 3600, minWarnMs: 3000, shape: { type: 'tiles', openMs: 4200 }, hit: { bars: 2 }, afterMs: 5000 },
  // 詠唱（大技）。止めると敵が倒れる
  roar: { id: 'roar', name: '大咆哮', say: '巨獣が力をためています。攻撃して止めてください', layer: 'arena', warnMs: 10000, minWarnMs: 8500, shape: { type: 'cast' }, hit: { bars: 3, debuff: 'slow', ms: 3000 }, afterMs: 1300 },
  verdict: { id: 'verdict', name: '永久凍結の判決', say: '主文。ユーザーを永久凍結に処する', layer: 'inner', warnMs: 10000, minWarnMs: 8500, shape: { type: 'cast' }, hit: { bars: 3, lock: 3000 }, afterMs: 1300 },
  shutdown: { id: 'shutdown', name: 'サービス終了', say: '本日をもちましてサービスを終了いたします', layer: 'arena', warnMs: 11000, minWarnMs: 9000, shape: { type: 'cast' }, hit: { bars: 4 }, afterMs: 1300 },
  // 内部層
  cache: { id: 'cache', name: 'キャッシュ圧縮', say: '法廷から離れたユーザーさまを圧縮します', layer: 'inner', warnMs: 4600, minWarnMs: 3500, shape: { type: 'donut', r: 5.6 }, hit: { bars: 2 } },
  innerStress: { id: 'innerStress', name: '負荷テスト', say: '内部負荷を測定しております', layer: 'inner', warnMs: 3000, shape: { type: 'circle', r: 3, count: 1, countAt5: 2 }, hit: { bars: 2 } },
  banAll: { id: 'banAll', name: '全権限BAN', say: 'ご不便をおかけしますが、権限をすべて削除いたします', layer: 'inner', warnMs: 4000, shape: { type: 'target', pick: 'nearest' }, hit: { bars: 6 } },
  gc: { id: 'gc', name: 'ガベージコレクション', say: '不要なプロセスを回収しております', layer: 'inner', warnMs: 3000, shape: { type: 'sweep', gap: 2.4, moveMs: 4000 }, hit: { bars: 3 }, afterMs: 4200 },
  tether: { id: 'tether', name: 'セッション結合', say: 'セッションを結合しております', layer: 'inner', warnMs: 6000, shape: { type: 'pair', len: 8 }, hit: { bars: 3 } },
  // 監視室
  verify: { id: 'verify', name: '二段階認証', say: '操作卓の足元で本人確認をお願いします', layer: 'meta', judge: 'leader', warnMs: 5200, shape: { type: 'verify', r: 1.55 }, hit: { bars: 1 }, afterMs: 2400 },
  fakeAlert: { id: 'fakeAlert', name: '偽アラート', say: '【重要】至急ご確認ください（ご確認いただく必要はございません）', layer: 'meta', warnMs: 3000, shape: { type: 'everyone' }, hit: { debuff: 'loading', ms: 3000 } },
  // どこでも
  load: { id: 'load', name: 'サーバー負荷', say: 'サーバーが混み合っております', layer: 'all', warnMs: 3000, shape: { type: 'everyone' }, hit: { bars: 1 } },
  // 最後
  consent: { id: 'consent', name: '再起動の同意', say: '再起動には全ユーザーさまの同意が必要です', layer: 'all', warnMs: 6000, judge: 'leader', shape: { type: 'jump', openMs: 3000 }, hit: {}, reward: 'win', afterMs: 2000 },
}

// ───────── 時間割 ─────────
/** 幕ごと・層ごとに、period 秒でくり返す。g に配列を書くと周ごとに順に替わる。minOverlap 以上の難易度でだけ出る */
/** nest：幕1 で巣に変わったあとは、こちらの技に替わる */
export interface Slot { at: number; g: string | string[]; minOverlap?: number; nest?: string }
export interface Track { period: number; slots: Slot[] }
/** 6 は空中戦（技は air.ts が決める） */
export type Act = 1 | 2 | 3 | 4 | 5 | 6
export const TIMELINE: Record<Act, Partial<Record<Layer, Track>>> = {
  1: { arena: { period: 38, slots: [{ at: 2, g: 'stress' }, { at: 7, g: ['saiteki', 'shinsa'], nest: 'unload' }, { at: 12, g: 'roar' }, { at: 24, g: ['migration', 'spread'] }, { at: 32, g: ['bandwidth', 'freeze'] }, { at: 36, g: 'yomikomi', minOverlap: 2 }] } },
  2: {
    arena: { period: 15, slots: [{ at: 7, g: 'afk' }] },
    inner: { period: 40, slots: [{ at: 2, g: ['innerStress', 'cache'] }, { at: 9, g: 'verdict' }, { at: 21, g: 'banAll' }, { at: 26, g: 'gc' }, { at: 33, g: 'tether', minOverlap: 1 }] },
    all: { period: 45, slots: [{ at: 20, g: 'load' }] },
  },
  3: {
    arena: { period: 15, slots: [{ at: 7, g: 'afk' }] },
    meta: { period: 25, slots: [{ at: 3, g: 'verify' }, { at: 12, g: 'fakeAlert' }] },
    all: { period: 45, slots: [{ at: 20, g: 'load' }] },
  },
  4: {
    arena: { period: 48, slots: [{ at: 2, g: 'stress' }, { at: 6, g: 'afk' }, { at: 11, g: 'shutdown' }, { at: 24, g: 'kick' }, { at: 29, g: ['manin', 'saiteki', 'portal', 'shinsa', 'yomikomi'] }, { at: 33, g: 'afk' }, { at: 37.5, g: 'unload' }] },
    inner: { period: 40, slots: [{ at: 2, g: ['innerStress', 'cache'] }, { at: 9, g: 'verdict' }, { at: 21, g: 'banAll' }, { at: 26, g: 'gc' }, { at: 33, g: 'tether' }] },
    meta: { period: 25, slots: [{ at: 3, g: 'verify' }, { at: 12, g: 'fakeAlert' }] },
    all: { period: 45, slots: [{ at: 20, g: 'load' }] },
  },
  5: { all: { period: 20, slots: [{ at: 2, g: 'consent' }] } },
  6: {},
}
