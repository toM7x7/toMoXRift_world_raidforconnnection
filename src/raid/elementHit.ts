/** 氷の輪と十字の雷が当たった瞬間の絵。氷は床から突き出す結晶、雷は空から落ちる太い稲妻。 */
import { AdditiveBlending, BufferGeometry, DoubleSide, Float32BufferAttribute, ShaderMaterial } from 'three'
import { rng } from './Architecture'
import { NOISE } from './fx'
import { CROSS_HALF, INNER_R, OUTER_R } from './species'

type V = [number, number, number]
const HX = 14, HZ = 15
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a: V): V => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }

/** 当たる範囲を結晶の群れで埋める（中央の円と外側）。大きい 1 本のまわりに小さいものが寄る */
export function spikeGeometry() {
  const r = rng(41), pos: number[] = [], nor: number[] = [], root: number[] = [], k: number[] = []
  const spike = (x: number, z: number, h: number, w: number, tx: number, tz: number, wait: number) => {
    const n = 6, spin = r() * 6.28, tone = r()
    const at = (i: number, y: number, s: number): V => { const a = spin + (i / n) * 6.2832, e = 1 + 0.22 * Math.sin(i * 2.4 + spin); return [x + tx * y + Math.cos(a) * w * s * e, y, z + tz * y + Math.sin(a) * w * s * e] }
    const tip: V = [x + tx * h + (r() - 0.5) * w * 0.5, h, z + tz * h + (r() - 0.5) * w * 0.5]
    const face = (a: V, b: V, c: V) => { const m = unit(cross(sub(b, a), sub(c, a))); for (const p of [a, b, c]) { pos.push(...p); nor.push(...m); root.push(x, z); k.push(wait, h, tone) } }
    for (let i = 0; i < n; i++) {
      const a = at(i, -0.1, 0.78), b = at(i + 1, -0.1, 0.78), c = at(i, h * (0.6 + 0.12 * (i % 2)), 1), d = at(i + 1, h * (0.6 + 0.12 * ((i + 1) % n % 2)), 1)
      face(a, c, b); face(b, c, d); face(c, tip, d)
    }
  }
  const group = (x: number, z: number, size: number, wait: number) => {
    const out = Math.atan2(z, x) + (r() - 0.5)
    spike(x, z, size * 1.9, size * 0.3, Math.cos(out) * 0.16, Math.sin(out) * 0.16, wait)
    for (let i = 0; i < 4; i++) {
      const a = r() * 6.28, d = size * (0.36 + 0.2 * r()), s = 0.4 + 0.45 * r()
      spike(x + Math.cos(a) * d, z + Math.sin(a) * d, size * 1.9 * s, size * 0.24 * s, Math.cos(a) * 0.42, Math.sin(a) * 0.42, wait + 0.05 + 0.05 * r())
    }
  }
  for (let i = 0; i < 9; i++) { const a = i * 2.4, d = Math.sqrt((i + 0.4) / 9) * (INNER_R - 0.7); group(Math.cos(a) * d, Math.sin(a) * d, 1.15 - 0.09 * d + 0.35 * r(), 0.02 * d) }
  for (let z = -HZ + 1; z <= HZ - 1; z += 2.3) for (let x = -HX + 1; x <= HX - 1; x += 2.3) {
    const px = x + (r() - 0.5) * 1.1, pz = z + (r() - 0.5) * 1.1, d = Math.hypot(px, pz)
    if (d > OUTER_R + 0.75) group(px, pz, 0.75 + 0.6 * r(), 0.03 * (d - OUTER_R))
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new Float32BufferAttribute(nor, 3))
  g.setAttribute('root', new Float32BufferAttribute(root, 2)); g.setAttribute('k', new Float32BufferAttribute(k, 3))
  return g
}
export const spikeMaterial = () => new ShaderMaterial({
  toneMapped: false, side: DoubleSide, uniforms: { uAge: { value: 0 } },
  vertexShader: `attribute vec2 root;attribute vec3 k;uniform float uAge;varying vec3 vN,vP;varying float vY,vT,vK;
    void main(){float t=clamp((uAge-k.x)/.13,0.,1.)-1.;float up=1.+2.6*t*t*t+1.6*t*t;float down=smoothstep(1.15+k.x+.25*k.z,1.75+k.x+.25*k.z,uAge);
      float s=max(0.,up)*(1.-down);vec3 q=vec3(root.x,0.,root.y)+(position-vec3(root.x,0.,root.y))*vec3(mix(.55,1.,s),s,mix(.55,1.,s));q.y-=.25*down;
      vY=position.y/k.y;vT=k.z;vK=down;vN=normalize(mat3(modelMatrix)*normal);vec4 w=modelMatrix*vec4(q,1.);vP=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
  fragmentShader: `uniform float uAge;varying vec3 vN,vP;varying float vY,vT,vK;${NOISE}
    void main(){vec3 n=gl_FrontFacing?vN:-vN,e=normalize(cameraPosition-vP);
      if(vK>0.&&h21(floor(vP.xy*9.)+floor(vP.z*9.))<vK*.9)discard;
      float l=.5+.5*dot(n,normalize(vec3(-.45,.75,.55))),f=pow(1.-abs(dot(n,e)),2.);
      vec3 c=mix(vec3(.05,.20,.50),vec3(.25,.66,.93),clamp(vY*1.1,0.,1.));c*=.45+.85*l;
      c=mix(c,vec3(.93,.99,1.),smoothstep(.62,1.02,vY)*.75);
      /* 中の筋と、縁の光 */
      float vein=smoothstep(.06,.0,abs(fbm(vP.xy*1.7+vP.z*1.3+vT*7.)-.5));c+=vec3(.2,.45,.55)*vein*.5+vec3(.5,.8,1.)*f*.55;
      c+=vec3(.6,.85,1.)*pow(max(0.,dot(reflect(-e,n),normalize(vec3(-.45,.75,.55)))),18.)*.8;
      c+=vec3(.7,.9,1.)*exp(-uAge*9.)*.7;
      gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
    }`,
})

/** 十字の腕に沿って落ちる稲妻。線分ごとにカメラへ向けた帯で、芯と光のにじみを 1 枚で描く */
export function strikeGeometry() {
  const r = rng(77), a: number[] = [], b: number[] = [], q: number[] = [], id: number[] = []
  const seg = (p: V, n: V, w: number, wait: number, y0: number, y1: number) => { for (const [e, s] of [[0, -1], [0, 1], [1, 1], [0, -1], [1, 1], [1, -1]]) { a.push(...(e ? n : p)); b.push(...(e ? p : n)); q.push((e ? -s : s), e ? -w : w, e ? y1 : y0); id.push(wait) } }
  const bolt = (x: number, z: number, w: number, wait: number) => {
    const n = 11, H = 15; let p: V = [x, 0, z], lean = 0, tilt = 0
    for (let i = 0; i < n; i++) {
      lean = lean * 0.4 + (r() - 0.5) * 1.5; tilt = tilt * 0.4 + (r() - 0.5) * 1.5
      const c: V = [p[0] + lean, (H * (i + 0.75 + 0.5 * r())) / n, p[2] + tilt]
      seg(p, c, w, wait, i / n, (i + 1) / n)
      if (i > 1 && i < 9 && r() < 0.3) { let f = c; const dx = (r() - 0.5) * 2.6, dz = (r() - 0.5) * 2.6; for (let j = 0; j < 3; j++) { const t: V = [f[0] + dx * (0.5 + r() * 0.6), f[1] - 0.45 - r() * 0.75, f[2] + dz * (0.5 + r() * 0.6)]; seg(f, t, w * (0.5 - 0.13 * j), wait + 0.02, i / n, i / n); f = t } }
      p = c
    }
  }
  const spots: [number, number][] = []
  for (let x = -12; x <= 12; x += 4) spots.push([x, 0]); for (let z = -13; z <= 13; z += 4.3) if (Math.abs(z) > 1) spots.push([0, z])
  spots.forEach(([x, z]) => bolt(x + (r() - 0.5) * CROSS_HALF * 0.9 * (x ? 0.4 : 1), z + (r() - 0.5) * CROSS_HALF * 0.9 * (x ? 1 : 0.4), 0.42 + 0.24 * r(), Math.hypot(x, z) * 0.018 + 0.03 * r()))
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(a, 3)); g.setAttribute('other', new Float32BufferAttribute(b, 3))
  g.setAttribute('q', new Float32BufferAttribute(q, 3)); g.setAttribute('wait', new Float32BufferAttribute(id, 1))
  return g
}
export const strikeMaterial = () => new ShaderMaterial({
  transparent: true, depthWrite: false, toneMapped: false, side: DoubleSide, blending: AdditiveBlending, uniforms: { uAge: { value: 0 } },
  vertexShader: `attribute vec3 other,q;attribute float wait;varying float vS,vW;varying vec2 vY;
    void main(){vec4 p=modelViewMatrix*vec4(position,1.),o=modelViewMatrix*vec4(other,1.);vec3 d=normalize(o.xyz-p.xyz),n=normalize(cross(d,p.xyz));
      float w=abs(q.y);p.xyz+=n*q.x*w*1.5-d*w*.07;vS=q.x*sign(q.y);vW=wait;vY=vec2(q.z,position.y);gl_Position=projectionMatrix*p;}`,
  fragmentShader: `uniform float uAge;varying float vS,vW;varying vec2 vY;
    void main(){float t=uAge-vW;if(t<0.)discard;
      /* 上から走り、2 度光って消える */
      float run=step(1.-t*14.,vY.x);float k=max(exp(-t*7.),.75*exp(-abs(t-.24)*13.))*run*(1.-smoothstep(.5,.62,t));
      float s=abs(vS);float core=smoothstep(.13,.05,s),glow=pow(1.-s,3.2);
      vec3 c=mix(vec3(1.,.62,.12),vec3(1.,.98,.86),core);float a=(core+glow*.42*smoothstep(0.,.8,vY.y))*k;
      if(a<.004)discard;gl_FragColor=vec4(c*a,1.);
      #include <colorspace_fragment>
    }`,
})
