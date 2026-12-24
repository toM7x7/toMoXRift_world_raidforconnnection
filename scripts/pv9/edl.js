/**
 * PV の時間割（編集の正本）。30 コマ／秒。画面の言葉もここに集める。
 * 曲は 144 拍／分＝1 小節 50 コマ・1 拍 12.5 コマ。曲の頭は TH。
 * 音は mix.py が同じ時間割（timeline.json）を読む。
 */
export const FPS = 30, W = 1920, H = 1080, BEAT = 12.5

/** 場面の並び [名前, コマ数] */
export const SEQ = [
  // A 受付
  ['a1', 50], ['a2', 165],
  // B 襲来（小節 0〜4）
  ['b1', 50], ['b2', 50], ['b3', 50], ['b4a', 13], ['b4b', 12], ['b4c', 13], ['b4d', 12], ['b4e', 50],
  // C 戦い（小節 5〜19。19 がサビの頭＝押し返す所）
  ['c1a', 25], ['c1b', 25], ['c1c', 50],
  ['c2a', 38], ['c2b', 24], ['c2c', 38],
  ['c3a', 12], ['c3b', 13], ['c3c', 12], ['c3d', 13], ['c3e', 12], ['c3f', 13], ['c3g', 25],
  ['c4a', 40], ['c4b', 20], ['c4c', 20], ['c4d', 20],
  ['h1', 25], ['h2', 25],
  ['c5', 50],
  ['c6a', 50], ['c6b', 50], ['c6c', 50],
  ['c7a', 50], ['c7b', 50],
  // D 映像が乱れて、受付AIがシャッターを下ろす（曲なし）
  ['cut', 61], ['d2', 196],
  // E 畳みかけ（小節 28〜29）と題名
  ['e1a', 12], ['e1b', 13], ['e1c', 12], ['e1d', 13], ['e1e', 25], ['e1f', 25],
  ['e2', 250],
]
let n = 0
export const AT = Object.fromEntries(SEQ.map(([name, len]) => { const a = n; n += len; return [name, a] }))
export const LEN = Object.fromEntries(SEQ), TOTAL = n
/** 曲の頭と、映像が乱れる所・曲が戻る所・最後の一撃 */
export const TH = AT.b1, STOP = AT.cut, BACK = AT.e1a, LAST = AT.e2

/** 字幕：[場面, 場面の頭からの秒, 長さ（秒）, 話す人, 言葉] */
export const SUBS = [
  ['a1', 0.28, 1.05, 'nez', 'ようこそ！'],
  ['a2', 0.02, 2.28, 'nez', '現在、接続は、'],
  ['a2', 2.83, 1.6, 'nez', '安定しています。'],
  ['c2a', 0.16, 1.05, 'mint', '足元、'],
  ['c2b', 0.0, 1.0, 'mint', '危ない！'],
  ['c6b', 0.03, 0.82, 'raika', '攻撃して、'],
  ['c6b', 0.89, 1.15, 'raika', '止めろー！'],
  ['c7a', 0.68, 1.66, 'raika', '押し返せー！'],
  ['d2', 1.1, 1.8, 'nez', 'この先の映像は、'],
  ['d2', 3.37, 1.25, 'nez', '準備中です。'],
  ['e2', 2.55, 1.85, 'nez', 'みなさまの接続は、'],
  ['e2', 4.55, 1.55, 'nez', 'わたしが守ります。'],
]
export const WHO = {
  nez: { name: '受付AI', color: '#6ff0dc', art: '/public/cut-nez-1.webp', eye: [0.485, 0.47], zoom: 0.72 },
  mint: { name: 'ミント', color: '#7df06a', art: '/public/cut-mint.webp', eye: [0.555, 0.5], zoom: 0.62 },
  raika: { name: 'ライカ', color: '#ffd23c', art: '/public/cut-raika.webp', eye: [0.555, 0.5], zoom: 0.6 },
}

/** 見出し：[場面, 秒, 長さ, 言葉, 色, 小さい言葉, 高さ, まん中の横位置]（書かなければ画面の下のまん中）。下に字幕がある所は、巨獣の顔を隠さない左上へ */
export const CAPS = [
  ['b4a', 0.03, 3.25, '1〜8人の協力レイドバトル', '#ffe27a', '自分のアバターで参加'],
  ['c2b', 0.1, 1.95, '予告を見て避ける', '#ff9a7a', '', 236, 540],
  ['c4a', 0.35, 2.85, '戦場が変わる', '#ffb066', ''],
  ['h1', 0.08, 1.56, '仲間を守る、回復する', '#8ff3a8', ''],
]
/** 装備の名札：[場面, 役目（大きく）, 色, 名前（小さく）]。見出しの GEAR_HEAD は 6 つを通して出す */
export const GEAR = [
  ['c3a', '近距離', '#ff5a3a', '紅蓮の双刃'], ['c3b', '遠距離', '#ffb62e', '流星の弓'], ['c3c', '回復', '#7bf266', '若葉の杖'],
  ['c3d', 'バランス', '#b98bff', '光のキューブ'], ['c3e', '防御', '#4aa6ff', '星環の盾'], ['c3f', '先読み', '#2fffe0', '解析の魔眼'],
]
export const GEAR_HEAD = '装備は6種類'
export const TAG = 'α版ver0.01　開発中の画面です'
export const LOST = ['映像の接続が切れました', '再接続しています…']
export const END = {
  big: 'α版ver0.01　開発中', small: 'ブラウザーで動くメタバース XRift のワールド　1〜8人',
  note: ['非公式のファンメイド企画です　　アバター：toMo　　声・曲・効果音：AIで生成'],
}

/**
 * 白く光る・画面が寄る所：[コマ, 強さ, 色]。切りかわりと拍に合わせる。
 * 短い場面が続く所（b4・c3・c4・e1）では、弱くするか使わない。広い面が 1 秒に 3 回を超えて光らないこと（flash.py で数える）
 */
export const HITS = [
  [AT.a2 + 72, 0.35, '#ffd9b0'],
  [AT.b1, 0.75, '#ffb070'], [AT.b2, 0.75, '#a8f0ff'], [AT.b3, 0.75, '#ffe89a'],
  [AT.b4e, 0.3, '#ffffff'],
  [AT.c1a, 0.85, '#ffffff'], [AT.c1b, 0.3, '#ffffff'], [AT.c1c, 0.35, '#ffffff'], [AT.c1c + 25, 0.5, '#ffd8b0'],
  [AT.c2c + 13, 0.85, '#ffc890'],
  [AT.c3g, 0.25, '#ffffff'],
  [AT.c4a, 0.3, '#ffb070'], [AT.c4b, 0.2, '#c8f6ff'], [AT.c4c, 0.2, '#fff0b8'], [AT.c4d, 0.2, '#ffc890'],
  [AT.h1 + 4, 0.35, '#c8e4ff'], [AT.h2, 0.3, '#c8ffd4'],
  [AT.c5 + 10, 0.95, '#fff2d8'],
  [AT.c6a, 0.4, '#ff9a80'], [AT.c6b, 0.4, '#ffffff'], [AT.c6c + 5, 0.95, '#ffffff'], [AT.c6c + 40, 0.4, '#ffd0a0'],
  [AT.c7a, 0.6, '#ffd0a0'], [AT.c7b, 0.5, '#c8ecff'],
  [AT.e1a, 0.5, '#d0f8ff'], [AT.e1b, 0.3, '#fff4c0'], [AT.e1c, 0.28, '#c0e8ff'], [AT.e1d, 0.28, '#ffd0b0'], [AT.e1e, 0.45, '#ffffff'], [AT.e1f, 0.35, '#ffb890'],
  [AT.e2, 1, '#ffffff'],
]
/** 光のにじみの強さ（ふつう 0.62）。白っぽい体に寄る所は弱める */
export const GLOW = { b4c: 0.18, c1b: 0.45, c3b: 0.45, c3c: 0.42, c3d: 0.18, c3e: 0.5, c3f: 0.22, e1b: 0.5, e1e: 0.4 }
/** 絵の明るさ（ふつう 1）。白い体が画面いっぱいになる所は少し落とす */
export const EXPO = { b4b: 0.9, b4c: 0.84, c3b: 0.88, c3d: 0.8, c3f: 0.88 }
/** あるコマがどの場面の何コマ目か */
export function where(f) {
  for (let i = SEQ.length - 1; i >= 0; i--) { const [name, len] = SEQ[i]; if (f >= AT[name]) return { name, i: Math.min(len - 1, f - AT[name]), len } }
}
