# XRift｜接続障害レイド（非公式）

![表紙](public/thumbnail.png)

ブラウザーで動くメタバース XRift のワールド。受付AIの案内で広場に入ると、別のワールドから巨獣が乗りこんでくる。仲間と角や腕を壊し、大技を止めて、追い返そう。1 人でも、8 人までの仲間とでも遊べる。

**XRift を題材にした、非公式のジョーク企画です。** 接続障害はゲームの中の作り話で、実際の障害や運営のお知らせとは関係ありません。

| | |
|---|---|
| いまの版 | α版 ver0.01（開発中。最後まで遊べる） |
| 遊ぶ所 | [XRift のワールド](https://app.xrift.net/world/13d16096-0c57-4f8c-9972-7cfb74857b25)（限定公開） |
| 紹介動画 | [PV（約 61 秒）](https://github.com/toM7x7/toMoXRift_world_raidforconnnection/releases/tag/ver0.01) |
| ワールド ID | `13d16096-0c57-4f8c-9972-7cfb74857b25` |
| XRift 上の版 | 9（2026-12-25、content hash `de80c5957522`） |
| 人数 | 1〜8 人 |
| 制限時間 | 本編 8〜12 分、空の戦い 6 分 20 秒〜8 分（難易度で変わる）。順調に進めば、本編は 5〜7 分ほどで決着する |
| 機種 | PC・スマホ・VR（スマホと VR の実機では、まだ確かめていない） |

## 遊び方

1. ロビーの左の台で装備を、正面の台で相手と難易度を選ぶ。右の壁では、攻撃や避け方を練習できる。
2. 戦っているあいだは、動きを止められたり、画面が見えにくくなったりする。説明を読んで、よければ「参加する」を押す。
3. 全員そろったら「戦闘開始」。
4. 敵の方を向いて攻撃する。正面 120° に入っていれば当たるので、細かくねらわなくてよい。
5. 床に赤い印が出たら離れ、緑の印には集まる。氷晶の飛竜の技だけは、離れる印が青い。
6. 大技の合図が出たら、みんなで攻撃を集めて止める。

| 操作 | PC | スマホ | VR |
|---|---|---|---|
| 攻撃 | クリック | タップ | トリガー |
| 台を押す | 台に向けてクリック | 台をタップ | 台に向けてトリガー |
| 飛ぶ（空の戦いだけ） | F キーでフライモード | 本体の操作 | 本体の操作 |

体力が 0 になると倒れる。仲間がそばに来るか、時間がたつと戻れる。時間で戻れる回数は全員で共有していて、使い切ったあとに全員が倒れると負け。

**装備**

| 装備 | 役目 |
|---|---|
| 紅蓮の双刃 | 近づいて攻撃。いちばん強い |
| 流星の弓 | 遠くから攻撃できる |
| 若葉の杖 | 見つめた仲間を回復する |
| 星環の盾 | 大技のダメージを半分にする |
| 解析の魔眼 | 次の技が 2 秒早く分かる |
| 光のキューブ | かたよりのない標準 |

**相手**：溶岩の巨獣、氷晶の飛竜、雷雲の神獣。クラウドくじらだけは空の上の相手で、フライモードで戦う。

**難易度**：ベータ版（やさしい）、正式版（標準）、繁忙期、仕様です（いちばん難しい）。

話の続きと、全部の技・数字は [ワールドの説明書](design/world.md) にある（**結末まで書いてある**）。

## ここにある物

| 場所 | 中身 |
|---|---|
| [ROADMAP.md](ROADMAP.md) | バージョンアップの計画。次の版の候補と、これから決めること |
| [roadmap/](roadmap/ver0.01.md) | 版ごとの記録と、次の版を書くときの[ひな形](roadmap/_template.md) |
| [design/world.md](design/world.md) | ワールドの説明書（ネタバレあり） |
| [design/engine.md](design/engine.md) | どのファイルが何をするか、技の足し方、はまった所 |
| [design/cutin.md](design/cutin.md)・[design/sound.md](design/sound.md) | カットインの決まりと、音の出どころ |
| [design/balance.json](design/balance.json) | 体力・制限時間・難易度の数字 |
| [docs/pv/](docs/pv/README.md) | PV の制作情報。ねらい、割り付け、作る順、確かめたこと。動画は [Releases](https://github.com/toM7x7/toMoXRift_world_raidforconnnection/releases/tag/ver0.01) |
| [scripts/](scripts/README.md) | 検査と制作の道具 |
| `src/`・`public/` | ワールドの中身 |

## 動かす

Node.js が要る。

```bash
npm install
npm run dev        # http://127.0.0.1:5342/
npm run build      # dist/ に書き出す
```

開発ページでは、灰色の人形が仲間の代わりに立ち、1 人で最後まで試せる。くわしくは [design/engine.md](design/engine.md)。

## 入れていない物

- **アバター（VRM）と、動きのファイル（VRMA）**。表紙と PV の撮影に使う。ワールドを動かすだけなら要らない
- PV のために撮った絵と、元の録音。完成した動画は、履歴が重くならないように [Releases](https://github.com/toM7x7/toMoXRift_world_raidforconnnection/releases/tag/ver0.01) に付けた
- 前の版の資料と、作業のメモ
- となりのフォルダー。`scripts/phone.mjs` は `lab/xrift-device-lab`、公開の道具は `node_modules/@xrift/cli` を読む

## 素材と権利

- コードは MIT（[LICENSE](LICENSE)）。`src/pv/vrm.mjs` は [three-vrm](https://github.com/pixiv/three-vrm)（MIT、pixiv Inc.）をまとめた物
- 声と、α版で足した効果音は、AI の音声生成で作った。それより前の効果音は CC0 の録音から作った。一覧は [design/sound.md](design/sound.md)
- 立体と絵は自作。溶岩の巨獣は、同じ作者の XRift アイテムの形を使っている
- XRift の公式ロゴは使っていない
