# エンジンの手引き

ゲームを動かしている仕組みと、技・時間割・数字の足し方。遊びの中身は [world.md](world.md)、カットインは [cutin.md](cutin.md)、音は [sound.md](sound.md)。後半の技の名前が出ます。

## 考え方

- **中身はデータ、動かすのはエンジン。** 技・時間割・装備は `src/raid/content.ts` の表、数字は [balance.json](balance.json) に書く。`gimmicks.tsx`・`combat.tsx` がそれを読んで動かす。`balance.json` の `input`・`skill`・`items` は企画のときのメモで、ゲームは読まない。装備の役目は [world.md](world.md) の 7 章が正しい。
- **計算と見た目を分ける。** `rules.ts`・`parts.ts`・`stageRules.ts`・`air.ts` は画面も通信も持たない計算だけ。同じ時刻に同じ式を使うので、だれの画面でも同じ床・同じ時刻表になる。
- **試合の状態を書くのは 1 人だけ。** 参加者の中から同じ式で「まとめ役」を選び、その端末だけが `raid:battle:v1` を書く。抜けたら次の人が引き継ぐ。ほかの人は自分の欄に、与えたダメージや体力を書く。
- **当たりは各自の端末で決める。** 予告が終わった時刻に、自分がどこにいたかを自分の端末で見る。結果を全員でそろえる必要がある技だけ、まとめ役が決める。

## どのファイルが何をするか（`src/raid/`）

- **中身（データ）**：装備（権限カード）、ギミック（形・予告・効果）、時間割（幕ごと・場所ごと）。<br>`content.ts`
- **ルール**：鍵の耐久、幕、出ているギミック、予告の長さ。<br>`rules.ts`
- **進行役**：まとめ役の仕事。幕・鍵・勝ち負け・的の選択。<br>`director.tsx`
- **ギミック**：形ごとの部品。どれも「予告 → 判定 → 効果」の順。<br>`gimmicks.tsx`
- **会場に合わせた技**：インスタンス移行、帯域シェア、キャッシュ圧縮、二段階認証、氷の輪、十字の雷。<br>`network.ts`・`NetworkWarnings.tsx`・`ElementField.tsx`・`elementHit.ts`
- **自分の状態**：体力、倒れる・起こす、効果のかかり方、援護の円。<br>`player.ts`・`Revive.tsx`・`support.ts`・`AllyPads.tsx`
- **攻撃と回復**：足元と頭の向きから前方 120° をねらう。回復だけは仲間を見つめる。<br>`combat.tsx`・`attackInput.ts`・`sector.ts`・`AttackArc.tsx`
- **ねらいと体の当たり**：ねらう部位の光、ボスの体の形、重なった人を外へ出す。<br>`Focus.tsx`・`hull.ts`・`Solid.tsx`
- **部位と大技**：壊せる部位、大技を止める量、ひるみ、破片。<br>`parts.ts`・`Bars.tsx`・`Shatter.tsx`
- **光の押し合い**：連打の合計と、光線の見た目。<br>`Clash.tsx`・`beam.tsx`
- **変わるステージ**：いつ・どこが変わるか、床と外の景色。<br>`stageRules.ts`・`Stage.tsx`・`stageFloor.ts`・`stageScenery.ts`・`Sink.tsx`
- **空の戦い**：時刻表と式、雲の上の景色、くじら。<br>`air.ts`・`SkyFight.tsx`・`Whale.tsx`・`skyArt.ts`・`skyU.ts`・`clouds.ts`
- **ボス**：巨獣 3 種、受付AI、審判官、監視室の目。<br>`species.ts`・`encounters.ts`・`Beast.tsx`・`beast/`・`Bosses.tsx`・`Host.tsx`・`Judge.tsx`・`Eye.tsx`・`Loot.tsx`
- **演出**：カットイン、節目の見せ場、円の技の見た目、当たった手ごたえ。<br>`CutIn.tsx`・`Moments.tsx`・`Show.tsx`・`Blast.tsx`・`Surge.tsx`・`Impact.tsx`・`Veil.tsx`
- **案内と表示**：味方の吹き出し、ロビーの練習、画面の割り付け、戦績。<br>`Guide.tsx`・`Practice.tsx`・`Companions.tsx`・`screen.ts`・`phone.ts`・`results.ts`
- **場所**：ロビー、接続広場、監視室、内部層、空。<br>`layout.ts`・`Places.tsx`・`Venue.tsx`・`Architecture.tsx`・`RoomAtmosphere.tsx`・`WorldPortals.tsx`・`WorldGraph.tsx`・`Signals.tsx`・`../Sky.tsx`
- **音と下ごしらえ**：効果音と声。隠れている物の描画プログラムをロビーで組み立て、初めての技で止まらないようにする。<br>`sound.tsx`・`Warm.tsx`
- **不具合の効果**：鈍足・停止・視界の遮断など。<br>`engine.tsx`・`debuffs.ts`・`Overlays.tsx`・`Traps.tsx`
- **共有**：人ごとの欄の読み書き。<br>`sync.tsx`

開発用のページ（`npm run dev`）だけで使う物は `src/dev.tsx`・`src/lab.tsx`・`src/pv/`。書き出したワールドには入らない。

## 技を足すには

1. `content.ts` の `GIMMICKS` に 1 行足す。`{ id, name, say（せりふ）, layer（場所）, warnMs（予告の長さ）, shape（形）, hit（効果） }`
2. `TIMELINE` の幕と場所に `{ at: 秒, g: id }` を 1 行足す。`g` を配列にすると、周ごとに順に替わる。
3. 新しい形が要るときだけ、`gimmicks.tsx` に「描き方と当たりの決め方」の部品を足す。

**形（`shape`）**

| 形 | 当たる人 |
|---|---|
| `circle` | 床の円の中にいる人 |
| `target` | まとめ役が選んだ 1 人（くじ、またはボスにいちばん近い人） |
| `everyone` | その場所の全員 |
| `spread` | 自分の円に、ほかの人が重なった人 |
| `pair` | 線で結ばれた 2 人。近すぎると当たる |
| `sweep` | 動く線に触れた人。すき間なら当たらない |
| `tiles` | 抜けた床の上にいた人 |
| `cast` | 時間内に決まった量を攻撃できなかったとき、その場所の全員 |
| `shell` | 抜け殻を守ってもらえなかった人 |
| `jump` | 全員がそろって跳べたかを、まとめ役が見る |
| `lane`・`stack`・`donut`・`verify` | 安全な区画への移動、集合、外周、立つ場所の確認 |
| `iceRing`・`thunderCross` | 氷の輪の外と内、雷の十字の中にいる人 |

**効果（`hit`）**：`bars`（体力を減らす数）、`debuff` と `ms`（不具合の効果と長さ）、`teleport`（飛ばす先）、`lock`（攻撃を止める長さ）、`eject`（内部層から戻す）。

**そのほか**：`minWarnMs`（難易度を上げても残す予告の長さ）、`minN`（この人数より少ないときは出さない）、`judge: 'leader'`（まとめ役が結果を決める）、時間割の `minOverlap`（高い難易度だけで出す）、`nest`（広場が変わったあとに替わる技）。

数字を変えたら `node scripts/balance.mjs` で、人数と難易度ごとの試合の長さを計算できる。

## 共有のキー

どれも XRift の `useInstanceState` に置く。`<id>` は参加者の ID。

| キー | 中身 | 書く人 |
|---|---|---|
| `raid:battle:v1` | 試合の状態 | まとめ役 |
| `raid:lobby:v1` | 難易度と次の相手 | 台を押した人 |
| `raid:me:<id>:v1` | 同意・参加・装備・体力・与えたダメージ | 本人 |
| `raid:port:v1` | 内部層への入口が開いている時刻 | 開けた人 |
| `raid:console:<番号>:v1` | 監視室の操作卓の進み | 押した人 |
| `raid:guard:<id>:v1` | 抜け殻の防壁 | 守った人 |
| `raid:heal:<id>:v1`・`raid:help:<id>:v1` | 回復と、起こしたこと | 助けた人 |
| `raid:appeal:v1` | 異議申し立てを押した時刻 | 押した人 |

値の形を変えるときは、終わりの `v1` を上げる。古い版の人と同じ部屋になっても、読み違えない。

## 開発用のページ

`npm run dev` で http://127.0.0.1:5342/ が開く。本物と同じ操作で遊べて、灰色の人形が仲間の代わりに立つ。

- `?cam=x,y,z,tx,ty,tz`：カメラを固定する（撮影用。`&hud` で自分用の表示も出す）
- `?lab=名前`：1 つの物だけを台に置いて見る（名前は `src/lab.tsx`）
- F キーで飛ぶ、R で上がる、V で下がる。本物のフライモードとは操作も速さも違う
- `window.__raid`：`raid`（いまの状態）、`clock.add(ミリ秒)`（時計を進める）、`damage(鍵, 量)`、`setCard(装備)`、`remote({x, z}, id)`・`show(id, 出すか)`（人形）、`press(id)`（台を押す）

## はまった所

- `<shaderMaterial uniforms={u}>` に渡した値は写される。あとから `u.x.value` を変えても効かない。`new ShaderMaterial` を `useMemo` で作って渡す。
- 動くボスの当たりは、親の `group` を動かしてもついて来ない。`setNextKinematicTranslation` で毎コマ動かす。
- 動く線の当たりを「線の位置が自分と同じか」で見ると、コマが落ちたときに取りこぼす。前のコマから越えたかで見る。
- 時刻に速さを掛けて回す物は、途中で速さを変えると角度が飛ぶ。速さは変えずに、足す角度で勢いを付ける。
- 回転体（three.js の `LatheGeometry`）は、点を「下 → 上」に並べる。逆だと面が裏返り、内側だけが見える。`node scripts/look.mjs faces "$(cat scripts/faces.js)"` で全部の物を調べられる。
- 広い床の模様は、Windows では描画プログラムの組み立てに数秒かかる物がある。用意が終わるまで、もとの床のまま待つ。
- 戻った人の足元に、次の移動の円を置かない。戻ったとたんに、また移動してしまう。
- `public/` にサブフォルダーを作らない。Windows からアップロードすると、その中のファイルが 404 になる。
- ワールドの側から、飛べるようにしたり、飛んでいるかを知ったりする API は無い（world-components 0.66.1 で確認）。`xrift.json` の `allowFly` で飛べる設定にしておき、飛ぶのは参加者にまかせ、高さで見分ける。
