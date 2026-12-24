/**
 * items/kaiju の身体と同じ関節配置を使う。操作・発声・持ち物用の当たりは持たず、
 * 広場で見える体だけを作る。表示の切り替えと弱点の当たりは Bosses.tsx が担当。
 */
import * as THREE from 'three'
import { makeKaijuMaterial, type KaijuSource } from './model'
import { breathe, gaitAt, look, roar, ROAR_S, walk } from './motions'
import { magmaGauntlet, magmaHorns } from './magmaParts'
import { REST, Sculpture, stompOf, type Breakable } from './sculpture'
import { mixPose, newPose, restPose, Rig, setTail, tp, ty } from './rig'

// 尾をそのまま伸ばすと背後に12m以上突き抜ける。壁まで6mの広場では横に巻く。
const BEND = [0.15, 0.34, 0.6, 0.62, 0.57, 0.47, 0.39, 0.36]
const SIZE = new THREE.Vector3(2.48, 2.52, 2.2)
const smooth = THREE.MathUtils.smoothstep

export class KaijuActor {
  readonly object = new THREE.Group()
  private rig: Rig
  private skin = makeKaijuMaterial()
  private flat = makeKaijuMaterial(this.skin.lights).material
  private skeleton: THREE.Skeleton
  private poses = { body: newPose(), action: newPose() }
  private meshes: THREE.SkinnedMesh[] = []
  private far = false
  private stride = 0
  private readonly extra = new Sculpture()
  readonly parts: Breakable
  /** 口の中（ワールド座標） */
  readonly mouth = new THREE.Vector3()

  constructor({ rig: data, skin }: KaijuSource) {
    this.object.name = 'raid-magma-beast'
    this.object.position.set(0, 0.03, -0.75)
    this.object.scale.copy(SIZE)
    this.flat.flatShading = true
    this.rig = new Rig(data)
    const rig = this.rig
    // 模型の手首・足首と曲げる方向を復元して、休止姿勢の逆行列を求める。
    const pose = restPose(rig, newPose())
    const { wristL, elbowL, ankleL, kneeL } = skin.bind
    const shoulder = rig.rest.get('upperArmL')!
    const hip = rig.rest.get('thighL')!
    ;[pose.hlx, pose.hly, pose.hlz] = wristL
    ;[pose.hrx, pose.hry, pose.hrz] = [-pose.hlx, pose.hly, pose.hlz]
    ;[pose.elx, pose.ely, pose.elz] = new THREE.Vector3().fromArray(elbowL).sub(shoulder).toArray()
    ;[pose.erx, pose.ery, pose.erz] = [-pose.elx, pose.ely, pose.elz]
    ;[pose.flx, pose.fly, pose.flz] = ankleL
    ;[pose.frx, pose.fry, pose.frz] = [-pose.flx, pose.fly, pose.flz]
    ;[pose.klx, pose.kly, pose.klz] = new THREE.Vector3().fromArray(kneeL).sub(hip).toArray()
    ;[pose.krx, pose.kry, pose.krz] = [-pose.klx, pose.kly, pose.klz]
    rig.solve(pose, false)
    const bones = skin.joints.map(name => {
      const bone = new THREE.Bone()
      bone.name = name
      bone.matrixAutoUpdate = bone.matrixWorldAutoUpdate = false
      return bone
    })
    this.skeleton = new THREE.Skeleton(bones, skin.joints.map(name => rig.matrix(name).clone().invert()))
    const identity = new THREE.Matrix4()
    for (const [name, geometry] of skin.geometries) {
      const material = geometry.getAttribute('normal') ? this.skin.material : this.flat
      const mesh = new THREE.SkinnedMesh(geometry, material)
      mesh.name = name
      mesh.bindMode = THREE.DetachedBindMode
      mesh.bind(this.skeleton, identity)
      mesh.matrixAutoUpdate = false
      mesh.frustumCulled = false
      mesh.visible = !name.endsWith('_lod')
      mesh.castShadow = mesh.receiveShadow = true
      // 軽い弱点メッシュだけが押す操作を受ける。
      mesh.raycast = () => {}
      this.object.add(mesh)
      this.meshes.push(mesh)
    }
    const bone = (name: string) => { const g = this.extra.joint(this.object, name, [0, 0, 0]); g.matrixAutoUpdate = false; return g }
    this.parts = { horn: bone('magma-horns'), armL: bone('magma-gauntlet-l'), armR: bone('magma-gauntlet-r') }
    this.extra.attach(this.parts.horn, magmaHorns())
    this.extra.attach(this.parts.armL, magmaGauntlet(1))
    this.extra.attach(this.parts.armR, magmaGauntlet(-1))
    this.drive(0, 0, 0, -1, 0)
  }

  setFar(far: boolean) {
    if (far === this.far) return
    this.far = far
    for (const m of this.meshes) m.visible = m.name.endsWith('_lod') === far
  }

  /** 予告中は背が熱くなり、判定に合わせて吠える。t は絶対時刻を秒に換え、桁を抑えたもの。 */
  drive(t: number, dt: number, velocity: number, roarTime: number, warning: number, down = 0, charge = 0, act = REST) {
    const rig = this.rig
    const { body, action } = this.poses
    const speed = Math.min(0.8, velocity / SIZE.z)
    breathe(rig, body, t)
    if (speed > 0.02) {
      const gait = gaitAt(speed)
      this.stride = (this.stride + dt / gait.T) % 1
      walk(rig, action, this.stride, gait, speed)
      mixPose(body, body, action, smooth(speed, 0.02, 0.3))
    }
    const pulse = 0.5 + 0.5 * Math.sin(t * 1.4)
    look(rig, body, Math.sin(t * 0.85) * 0.09, 0.16 + 0.06 * pulse, 1)
    body.jaw = 0.18 + 0.10 * pulse
    if (roarTime >= 0 && roarTime < ROAR_S) {
      roar(rig, action, roarTime)
      // 将来の狙い先を示す予告と混同しないよう、咆哮中も口元を客席側に向ける。
      look(rig, action, 0, 0.10, 0.78)
      mixPose(body, body, action, smooth(roarTime, 0, 0.42) * (1 - smooth(roarTime, 2.3, ROAR_S)))
    }
    {
      // 構え：手を腰に当てず、爪を体の前へ出して左右に開く。右手を少し高く
      const p = body, k = 1 - smooth(roarTime, 0, 0.42) * (1 - smooth(roarTime, 2.3, ROAR_S)), l = THREE.MathUtils.lerp, w = Math.sin(t * 1.4 - 0.5) * 0.03
      const g = roarTime >= 0 && roarTime < ROAR_S ? k : 1
      p.hlx = l(p.hlx, 1.12, g); p.hly = l(p.hly, 1.22 + w, g); p.hlz = l(p.hlz, 0.72, g); p.elx = l(p.elx, 0.95, g); p.ely = l(p.ely, -0.5, g); p.elz = l(p.elz, -0.5, g)
      p.hrx = l(p.hrx, -1.08, g); p.hry = l(p.hry, 1.44 - w, g); p.hrz = l(p.hrz, 0.8, g); p.erx = l(p.erx, -0.95, g); p.ery = l(p.ery, -0.5, g); p.erz = l(p.erz, -0.5, g)
      p.cpitch += 0.06 * g; p.apitch += 0.05 * g; p.cyaw += 0.06 * Math.sin(t * 0.6) * g
    }
    if (charge > 0) {
      // 大技の溜め：腰を落として腕を大きく開き、熱を胸に集めて震える
      const p = body, k = charge, l = THREE.MathUtils.lerp, q = Math.sin(t * 57) * 0.006 * k
      p.py -= 0.15 * k; p.px += q; p.ppitch += 0.1 * k; p.apitch += 0.05 * k; p.cpitch -= 0.1 * k
      p.npitch += 0.1 * k; p.hpitch -= 0.08 * k; p.jaw = l(p.jaw, 0.42 + 0.05 * Math.sin(t * 31), k)
      for (const s of [1, -1]) {
        const x = s * (1.36 + q), y = 1.98, z = 0.36
        if (s > 0) { p.hlx = l(p.hlx, x, k); p.hly = l(p.hly, y, k); p.hlz = l(p.hlz, z, k); p.elx = l(p.elx, 0.7, k); p.ely = l(p.ely, -0.8, k) }
        else { p.hrx = l(p.hrx, x, k); p.hry = l(p.hry, y, k); p.hrz = l(p.hrz, z, k); p.erx = l(p.erx, -0.7, k); p.ery = l(p.ery, -0.8, k) }
      }
    }
    const { up, sink } = stompOf(act.stomp)
    if (up > 0 || sink !== 0) {
      // 右足を高く上げ、体を左へ預けてから踏み下ろす
      const p = body
      p.px += 0.17 * up; p.py += 0.05 * up - 0.17 * sink; p.proll -= 0.1 * up; p.apitch += -0.1 * up + 0.16 * sink; p.cpitch += -0.08 * up + 0.12 * sink; p.croll += 0.09 * up
      p.fry += 0.52 * up; p.frz += 0.34 * up; p.frx -= 0.08 * up; p.fpr -= 0.3 * up
      // 顔は踏む先へ。咆哮の途中でも上を向かせない
      const face = THREE.MathUtils.lerp; p.npitch = face(p.npitch, 0.16, up); p.hpitch = face(p.hpitch, 0.14, up); p.cpitch = face(p.cpitch, 0.02, up * 0.8)
      p.hly += 0.42 * up; p.hlx += 0.22 * up; p.hry += 0.3 * up; p.hrx -= 0.3 * up
    }
    if (act.beam > 0) {
      // 光線：足を前後に踏ん張り、前へ倒れこんで口から撃つ。押し返されると上体が起きる
      const p = body, k = act.beam, l = THREE.MathUtils.lerp, q = Math.sin(t * 61) * 0.007 * k, back = act.push * k
      p.py -= (0.33 - 0.12 * back) * k; p.pz += 0.12 * k - 0.24 * back; p.px += q
      p.flz += 0.36 * k; p.frz -= 0.42 * k; p.flx += 0.2 * k; p.frx -= 0.22 * k
      p.apitch += 0.17 * k - 0.24 * back; p.cpitch += 0.15 * k - 0.2 * back + q
      p.npitch = l(p.npitch, -0.12, k); p.hpitch = l(p.hpitch, -0.16, k); p.cyaw += 0.25 * act.yaw * k; p.nyaw = l(p.nyaw, 0.35 * act.yaw, k); p.hyaw = l(p.hyaw, 0.4 * act.yaw, k); p.jaw = l(p.jaw, 0.78 + 0.04 * Math.sin(t * 37), k)
      for (const s of [1, -1]) {
        const x = s * (1.12 + 0.12 * back), y = 1.02 + 0.3 * back, z = -0.12
        if (s > 0) { p.hlx = l(p.hlx, x, k); p.hly = l(p.hly, y, k); p.hlz = l(p.hlz, z, k); p.elx = l(p.elx, 0.9, k); p.ely = l(p.ely, 0.1, k); p.elz = l(p.elz, -0.7, k) }
        else { p.hrx = l(p.hrx, x, k); p.hry = l(p.hry, y, k); p.hrz = l(p.hrz, z, k); p.erx = l(p.erx, -0.9, k); p.ery = l(p.ery, 0.1, k); p.erz = l(p.erz, -0.7, k) }
      }
      p.heat = Math.max(p.heat, 0.5 * k)
    }
    if (down > 0) {
      // 片手をついてうずくまる
      const p = body, k = down
      p.py -= 0.27 * k; p.pz -= 0.1 * k
      p.ppitch += 0.16 * k; p.apitch += 0.2 * k; p.cpitch += 0.24 * k; p.croll += 0.07 * k
      p.npitch += 0.12 * k; p.hpitch += 0.2 * k; p.jaw = Math.max(p.jaw, 0.36 * k)
      const l = THREE.MathUtils.lerp
      p.hlx = l(p.hlx, 0.62, k); p.hly = l(p.hly, 0.3, k); p.hlz = l(p.hlz, 0.72, k)
      p.hrx = l(p.hrx, -0.6, k); p.hry = l(p.hry, 0.66, k); p.hrz = l(p.hrz, 0.6, k)
    }
    // 見上げる人からは、少しのけぞるだけで顎の裏しか見えない。どの動きの途中でも、顔は客席へ向けたままにする
    const nod = 0.12 - (body.ppitch + body.apitch + body.cpitch + body.npitch + body.hpitch)
    if (nod > 0) { body.npitch += nod * 0.45; body.hpitch += nod * 0.55 }
    for (let i = 0; i < BEND.length; i++) {
      setTail(body, i, tp(body, i) * 0.12, BEND[i] + ty(body, i) * 0.28)
    }
    rig.solve(body)
    for (const bone of this.skeleton.bones) bone.matrixWorld.copy(rig.matrix(bone.name))
    this.parts.horn.matrix.copy(rig.matrix('head'))
    this.object.updateWorldMatrix(true, false)
    this.mouth.set(0, -0.06, 0.34).applyMatrix4(rig.matrix('head')).applyMatrix4(this.object.matrixWorld)
    this.parts.armL.matrix.copy(rig.matrix('forearmL'))
    this.parts.armR.matrix.copy(rig.matrix('forearmR'))
    const l = this.skin.lights
    l.time.value = t
    l.mouth.value = body.jaw
    l.eye.value = 1.5 + warning
    l.glow.value = warning > 0 ? warning * 1.26 : Math.min(1.2, body.heat * 2.25)
    l.mouth.value += charge * 0.6 + act.beam * 0.9
    l.heat.value = Math.min(1.25 + charge * 0.5, charge * 0.7 + 0.45 + 0.18 * pulse + body.heat + warning * 0.45)
  }

  dispose() {
    for (const m of this.meshes) m.geometry.dispose()
    this.skin.material.dispose()
    this.flat.dispose()
    this.extra.dispose()
    this.skeleton.dispose()
  }
}
