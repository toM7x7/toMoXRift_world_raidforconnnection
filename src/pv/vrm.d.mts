/** scripts/pv9/build-vrm.mjs が作る vrm.mjs（three-vrm 3.5.5、MIT）の型。使う所だけ */
import type { AnimationMixer, Color, KeyframeTrack, Object3D, ShaderMaterial, Vector3 } from 'three'
import type { GLTFLoaderPlugin, GLTFParser } from 'three/addons/loaders/GLTFLoader.js'

export class VRMLoaderPlugin implements GLTFLoaderPlugin { constructor(parser: GLTFParser, options?: object); readonly name: string }
export class VRMAnimationLoaderPlugin implements GLTFLoaderPlugin { constructor(parser: GLTFParser, options?: object); readonly name: string }
export interface VRMAnimation {
  duration: number
  restHipsPosition: Vector3
  humanoidTracks: { translation: Map<string, KeyframeTrack>; rotation: Map<string, KeyframeTrack> }
}
export interface VRM {
  scene: Object3D
  meta: { metaVersion: '0' | '1' }
  humanoid: { getNormalizedBoneNode(name: string): Object3D | null; getRawBoneNode(name: string): Object3D | null; update(): void; autoUpdateHumanBones: boolean; normalizedHumanBonesRoot: Object3D }
  expressionManager?: { setValue(name: string, v: number): void; getExpression(name: string): unknown; update(): void; expressionMap: Record<string, unknown> }
  lookAt?: { target?: Object3D | null; autoUpdate: boolean; yaw: number; pitch: number; update(delta: number): void }
  springBoneManager?: { update(delta: number): void; reset(): void; setInitState(): void; joints: Set<{ bone: Object3D; center: Object3D | null; settings: { stiffness: number; gravityPower: number; dragForce: number; hitRadius: number } }> }
  materials?: ShaderMaterial[]
  update(delta: number): void
}
export class MToonMaterial extends ShaderMaterial { isOutline: boolean; shadeColorFactor: Color; outlineWidthFactor: number }
export const VRMUtils: { rotateVRM0(vrm: VRM): void; removeUnnecessaryVertices(root: Object3D): void; combineSkeletons(root: Object3D): void; deepDispose(o: Object3D): void }
export type { AnimationMixer }
