# 検査と制作の道具

どれも `worlds/raid-boss` で動かす。書き出す先は `output/`（git に入れない）。

「開発サーバー」とある物は、先に `npm run dev`（5342）を動かしておく。検査のあいだは `src` を書きかえない。画面が読み直されて、検査が落ちる。

## 遊びの検査

| 命令 | 見る所 | 開発サーバー |
|---|---|---|
| `node scripts/scenario.mjs` | 入室から決着まで。観戦・時間切れ・助け起こし・まとめ役の引き継ぎも | 要る |
| `node scripts/scenario-gimmicks.mjs` | 上の検査に出てこない技 | 要る |
| `node scripts/parts-check.mjs` | 部位を壊す、大技を止める、戦績 | 要る |
| `node scripts/lives-check.mjs` | 体力、再接続の回数、負け | 要る |
| `node scripts/solid-check.mjs`・`walkin.mjs` | ボスの体を通り抜けないか | 要る |
| `node scripts/sky-check.mjs [rise\|dodge\|evening\|night\|host]` | 空の戦い | 要る |
| `node scripts/network-browser.mjs` | 会場に合わせた技の、予告と判定 | 要る |
| `node scripts/party.mjs` | 巨獣 3 種・援護 3 種・装備 6 種 | 要る |
| `node scripts/play.mjs 名前` | マウスとキーの操作だけで、参加から攻撃まで | 要る |
| `node scripts/idle.mjs 60` | 何もしない人が、いつ負けるか | 要る |
| `node scripts/network.mjs`・`party-check.mjs` | 時間割と、床の境目の計算 | いらない |
| `node scripts/clash-check.mjs` | 光の押し合いの数え方と期限 | いらない |
| `node scripts/sector-check.mjs` | 攻撃の範囲と、PC・タップ・VR の入力 | いらない |
| `node scripts/hit-check.mjs` | 押したら当たるか。届かない所からの連撃、押しっぱなし、戦闘の曲 | 要る |
| `node scripts/balance.mjs` | 人数と難易度ごとの試合の長さ。`trace` で 1 試合を追う | いらない |

`bash scripts/all.sh scenario parts-check …` で、3 本ずつ並べて流せる。パソコンが混んでいると、時刻に厳しい検査が落ちることがある。落ちたら 1 本だけで流し直して見分ける。

## 画面の検査と撮影

| 命令 | 見る所 | 開発サーバー |
|---|---|---|
| `node scripts/screen-check.mjs` | スマホ・タブレット 19 通りの大きさで、表示が重ならないか | いらない |
| `node scripts/phone.mjs 390x844,844x390` | スマホの場面を撮って、字の大きさと重なりを測る（`lab/xrift-device-lab` が要る） | いらない |
| `node scripts/held.mjs [390x844 touch]` | 手に持った装備 6 種の、構えと振り | 要る |
| `node scripts/held-vr.mjs` | VR をまねて、手に持った装備 6 種を撮る（`lab/xrift-device-lab` が要る） | いらない |
| `node scripts/held-body.mjs アバター.vrm` | アバターの手に持たせた姿 | 要る |
| `node scripts/vr-layout.mjs` | VR の案内とボスの体力の置き場所 | 要る |
| `node scripts/eye.mjs 名前` → `python scripts/overview.py 名前` | 遊ぶ人の目の高さで全場面を撮り、一覧にする | 要る |
| `node scripts/seq.mjs 名前 場面` → `python scripts/strip.py 名前` | 時計を止めて 1 コマずつ撮る | 要る |
| `node scripts/look.mjs 名前 "手順"` | 好きな場所と時刻を 1 枚ずつ撮る | 要る |
| `node scripts/look.mjs faces "$(cat scripts/faces.js)"` | 面が裏返しの立体が無いか | 要る |
| `node scripts/cut.mjs 名前`・`moments.mjs 名前` | カットインの見た目と、試合の中で出るか | 要る |
| `node scripts/perf.mjs 5342` | 場面ごとのコマ時間 | 要る |

## 素材を作る

| 命令 | 作る物 |
|---|---|
| `node scripts/cover-shot.mjs` → `node scripts/cover.mjs` | 表紙。場面は `cover-set.mjs`。開発サーバーと、手元のアバターが要る |
| `node scripts/cut-raw.mjs` → `python scripts/cut-art.py` | カットインの顔の絵 `public/cut-*.webp` |
| `python scripts/sound/slice.py` | 効果音と声 `public/se-*`・`v-*`。元の録音が要る |
| `node scripts/hull.mjs` | ボスの体の大きさを測る（`src/raid/hull.ts` の数字） |
| `scripts/pv9/` | PV。[作る順](../docs/pv/README.md#作る順) |

## 公開

1. `npm run build`
2. `node scripts/dist-check.mjs`：ビルドした物を、本番と同じ読みこみ方で動かす
3. `xrift check world` → `xrift upload world`
4. `node scripts/verify-release.mjs`：配信されたファイルが、手元の物と同じかを確かめる
5. `node scripts/dist-check.mjs --live`：配信元から直接読んで動かす

2・4・5 は、このワークスペースの XRift CLI（`node_modules/@xrift/cli`）を読む。
