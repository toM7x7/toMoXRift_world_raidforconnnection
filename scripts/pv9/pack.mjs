/**
 * 書き出したコマと音を 1 本の動画にする。
 *   node scripts/pv9/pack.mjs draft            → output/pv9/draft.mp4（見通し用、軽い）
 *   node scripts/pv9/pack.mjs rush 出力.mp4     → 1080p30・H.264 High・AAC。50,000,000 バイト未満になるように 2 回通しで割りふる
 */
import { spawnSync } from 'node:child_process'
import { existsSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { TOTAL } from './edl.js'
const root = resolve(import.meta.dirname, '../../output/pv9'), [dir = 'draft', to] = process.argv.slice(2), out = to ? resolve(to) : join(root, dir + '.mp4')
// ffmpeg は、環境変数 FFMPEG か、python の imageio-ffmpeg に入っている物を使う
const FF = process.env.FFMPEG || spawnSync('python', ['-c', 'import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())'], { encoding: 'utf8' }).stdout?.trim()
if (!FF || !existsSync(FF)) throw Error('ffmpeg が見つからない（pip install imageio-ffmpeg）')
const LIMIT = 50_000_000, sec = TOTAL / 30
for (let i = 0; i < TOTAL; i++) if (!existsSync(join(root, 'cut-' + dir, String(i).padStart(5, '0') + '.jpg'))) throw Error('コマが足りない: ' + i)
const run = (a) => { const r = spawnSync(FF, ['-hide_banner', '-loglevel', 'error', '-y', ...a], { encoding: 'utf8', maxBuffer: 1 << 26 }); if (r.status) throw Error(r.stderr) }
const src = ['-framerate', '30', '-i', join(root, 'cut-' + dir, '%05d.jpg')], color = 'scale=in_color_matrix=bt601:in_range=pc:out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p', tags = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv']
if (dir === 'draft') run([...src, '-i', join(root, 'mix.wav'), '-vf', 'scale=960:540,' + color, ...tags, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-c:a', 'aac', '-b:a', '160k', '-shortest', '-movflags', '+faststart', out])
else {
  // 1 秒ごとの割りふり。48.6MB をねらい、音 256kbps と入れ物のぶんを引く
  const kbps = Math.floor((48_600_000 * 8) / sec / 1000 - 256 - 12), log = join(root, 'x264'), v = ['-vf', color, ...tags, '-c:v', 'libx264', '-preset', 'slow', '-profile:v', 'high', '-level', '4.2', '-b:v', kbps + 'k', '-maxrate', '16M', '-bufsize', '20M', '-g', '60', '-bf', '3', '-x264-params', 'aq-mode=3:aq-strength=0.9:deblock=-1,-1']
  run([...src, ...v, '-pass', '1', '-passlogfile', log, '-an', '-f', 'null', 'NUL']); run([...src, '-i', join(root, 'mix.wav'), ...v, '-pass', '2', '-passlogfile', log, '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-metadata', 'title=XRift｜接続障害レイド α版ver0.01 開発中', '-shortest', '-movflags', '+faststart', out])
}
const size = statSync(out).size; console.log(out, (size / 1e6).toFixed(2) + ' MB', sec.toFixed(2) + ' 秒'); if (size >= LIMIT) throw Error('50MB を超えた')
