# 音

声と効果音は 2 種類ある。ワールドに入れている音は `public/se-*`・`public/v-*`、鳴らし方は `src/raid/sound.tsx`。PV の曲と音は [PV の制作情報](../docs/pv/README.md)。

## α版で足した音

Codex の Sound（AI の音声生成）で、このワールドのために作った。声は用意されている声から選び、実在の人の声はまねていない。

1. 長い録音 1 本に何種類かを入れてもらう。指示には、何秒から何秒に何の音がほしいかを書く。
2. `python scripts/sound/slice.py` で、使う所だけを切り出す。切る時刻の表も、このファイルにある。
3. 波形と、声の文字起こしで確かめる。

元の録音は大きいので、このリポジトリには入れていない。**人の耳での確認は、まだしていない。**

| 音 | 使う所 |
|---|---|
| `bgm-battle` | 戦闘の曲。`python scripts/sound/bgm.py` で、紹介動画の曲からくり返せる形に切り出す。頭の 5 小節が前奏、そのあと 23 小節（38 秒）をくり返す |
| `se-swing` | 装備を振る |
| `v-*`（11 本） | 受付AI の声。字幕と同じ時に鳴る |
| `se-cut-*`（4 本） | カットインの帯 |
| `se-land-*`・`se-roar-magma`・`se-roar-frost`・`se-roar-storm` | 巨獣の着地と咆哮 |
| `se-crack`・`se-stop`・`se-fall` | 部位を壊した、大技を止めた、床が抜けた |
| `se-charge`・`se-push`・`se-glitch-1`・`se-glitch-2`・`se-alarm`・`se-call` | 大技の溜め、押し合いの決着、乱れ、警報、受付の呼び出し |

曲は戦闘のあいだだけ流れる。受付AI の声と大技の音のあいだは小さくし、接続が切れているあいだはこもらせ、残り 1 分で少し速くする。裏切りの場面と、勝ち負けが決まったあとは止まる。

声の台詞は 11 本。`v-back`・`v-burst`・`v-caged`・`v-erase`・`v-hello`・`v-intrude`・`v-shutdown`・`v-stable`・`v-threat`・`v-verdict`・`v-zero`。

## それより前からある音

どれも CC0 1.0（表示の義務なし）の録音から作った、同じ作者の XRift アイテムの音。

| このワールド | 元のアイテム |
|---|---|
| `se-roar`・`se-step-1`・`se-step-2`・`se-cage`・`se-win`・`se-return` | ななつ玉 |
| `se-boom`・`se-beam-loop`・`se-fire`・`se-heart` | チャージ気功波 |
| `se-hit-1`〜`3`・`se-clash-1`〜`3`・`se-hurt`・`se-ok`・`se-finish` | 連弾気弾 |
| `se-bell-1`・`se-bell-2` | トナカイ |

音の大きさと、聞こえる距離は `sound.tsx` の `CUES` の表。
