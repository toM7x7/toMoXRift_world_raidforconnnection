// 既存アイテムのメッシュをローカルで展開。ワールド側にはランタイムのデコーダーを含めない。
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { readFileSync, writeFileSync } from 'node:fs'
import { gzipSync, gunzipSync } from 'node:zlib'
import assert from 'node:assert/strict'

const src = new URL('../../../items/kaiju/public/kaiju_b.glb.gz', import.meta.url)
const dst = new URL('../public/kaiju_b.glb.gz', import.meta.url)
const glb = gunzipSync(readFileSync(src))
const offset = 20 + glb.readUInt32LE(12)
assert.equal(glb.toString('ascii',0,4),'glTF')
const json = JSON.parse(glb.toString('utf8',20,offset))
const bin = glb.subarray(offset+8)
const ext = 'EXT_meshopt_compression'
assert.deepEqual(json.extensionsUsed, [ext])
const decoded = Buffer.alloc(json.buffers[1].byteLength)
await MeshoptDecoder.ready
for(const view of json.bufferViews){
  const m=view.extensions[ext]
  assert.equal(view.buffer,1)
  assert.equal(m.buffer,0)
  assert.equal(m.count*m.byteStride,view.byteLength)
  const start=view.byteOffset || 0
  const target=decoded.subarray(start,start+view.byteLength)
  const pos=m.byteOffset || 0
  MeshoptDecoder.decodeGltfBuffer(target,m.count,m.byteStride,bin.subarray(pos,pos+m.byteLength),m.mode,m.filter)
  view.buffer=0
  delete view.extensions[ext]
  if (!Object.keys(view.extensions).length) delete view.extensions
}
delete json.extensionsUsed
delete json.extensionsRequired
json.buffers=[{byteLength:decoded.byteLength}]
const info=Buffer.from(JSON.stringify(json))
const head=Buffer.alloc(20+Math.ceil(info.length/4)*4+8,32)
head.write('glTF',0)
head.writeUInt32LE(2,4)
head.writeUInt32LE(head.length+decoded.length,8)
head.writeUInt32LE(head.length-28,12)
head.write('JSON',16)
info.copy(head,20)
head.writeUInt32LE(decoded.length,head.length-8)
head.write('BIN\0',head.length-4)
const file=gzipSync(Buffer.concat([head,decoded]),{level:9})
writeFileSync(dst,file)
console.log('beast GLB',json.bufferViews.length,'views,',file.length,'bytes')
