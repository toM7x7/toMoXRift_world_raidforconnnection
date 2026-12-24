#!/bin/bash
# 検査を 3 本ずつ並行で流す。 bash scripts/all.sh 名前 名前 …（名前は 拡張子なし。引数つきは 名前:引数）
mkdir -p output/logs
printf '%s\n' "$@" | xargs -P 3 -I{} bash -c 'n="{}"; f=${n%%:*}; a=${n#*:}; [ "$a" = "$n" ] && a=""; timeout 280 node scripts/$f.mjs $a > "output/logs/${n/:/-}.log" 2>&1; echo "$n exit=$?"'
