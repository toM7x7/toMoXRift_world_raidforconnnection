// 上げた版を XRift から読み戻し、配信対象の全ファイルが手元の dist と同じか SHA-256 で確かめる。
// 結果は docs/release-record.json。 node scripts/verify-release.mjs
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { getAuthenticatedClient } from '../../../node_modules/@xrift/cli/dist/lib/api.js'
import { scanDirectory } from '../../../node_modules/@xrift/cli/dist/lib/project-config.js' // 送るファイルの選び方は CLI と同じ
const base = join(import.meta.dirname, '..'), dist = join(base, 'dist')
const sha = (b) => createHash('sha256').update(b).digest('hex')
const json = async (p) => JSON.parse(await readFile(join(base, p), 'utf8'))
try {
  const { ignore } = (await json('xrift.json')).world, meta = await json('.xrift/world.json')
  const client = await getAuthenticatedClient(), read = async () => { const res = await client.get(`/api/public/v1/worlds/${meta.id}`); return res.data.data ?? res.data }
  const last = await json('docs/release-record.json').catch(() => null)
  let w = await read()
  // 上げてから 20 秒ほどは前の版が返ってくる。版が進むまで待つ（最大 1 分）
  for (let i = 0; i < 12 && last && last.uploadedAt !== meta.lastUploadedAt && w.currentVersionNumber === last.version; i++) { await new Promise((r) => setTimeout(r, 5000)); w = await read() }
  const root = w.sceneUrl.slice(0, w.sceneUrl.lastIndexOf('/') + 1)
  const files = (await scanDirectory(dist, ignore)).map((f) => relative(dist, f).replaceAll('\\', '/')).filter((f) => !/uikit-[^/]+\.js$/.test(f)) // uikit の 2 本は CLI 0.26 の標準設定が送らない
  const bad = []
  for (let i = 0; i < files.length; i += 6) await Promise.all(files.slice(i, i + 6).map(async (f) => {
    const r = await fetch(root + f.split('/').map(encodeURIComponent).join('/').replaceAll('%40', '@'))
    if (r.status !== 200) return bad.push(`${f} HTTP ${r.status}`)
    if (sha(Buffer.from(await r.arrayBuffer())) !== sha(await readFile(join(dist, f)))) bad.push(`${f} 中身が違う`)
  }))
  const rec = { id: w.id, name: w.name, status: w.status, isPublic: w.isPublic, version: w.currentVersionNumber, contentHash: root.split('/').at(-2), description: w.description, thumbnailUrl: w.thumbnailUrl, uploadedAt: meta.lastUploadedAt, files: files.length, mismatched: bad }
  await writeFile(join(base, 'docs/release-record.json'), JSON.stringify(rec, null, 2) + '\n')
  console.log(JSON.stringify(rec, null, 2)); if (bad.length) process.exitCode = 1
} catch (e) { console.error('読み戻しに失敗', e.response?.status ?? e.message); process.exitCode = 1 }
