import { AttackArc } from './raid/AttackArc'
import { LocalView } from './raid/Overlays'
import { Clash, inClash } from './raid/Clash'
import { CutIn } from './raid/CutIn'
import { Moments } from './raid/Moments'
import { Impact } from './raid/Impact'
import { Guide } from './raid/Guide'
import { Practice } from './raid/Practice'
import { ElementField } from './raid/ElementField'
import { Companions } from './raid/Companions'
import { AllyPads } from './raid/AllyPads'
import { Focus } from './raid/Focus'
import { Relics } from './raid/Relics'
import { Held } from './raid/Held'
import { SpawnPoint } from '@xrift/world-components'
import { Bosses } from './raid/Bosses'
import { Combat } from './raid/combat'
import { Director } from './raid/director'
import { DebuffEngine } from './raid/engine'
import { Gimmicks } from './raid/gimmicks'
import { SPAWN } from './raid/layout'
import { AvatarHide, LoadingVeil, ViewHooks, WorldLayer } from './raid/Overlays'
import { Places } from './raid/Places'
import { Revivers } from './raid/Revive'
import { RoomSync } from './raid/sync'
import { LocalTraps } from './raid/Traps'
import { Sky } from './Sky'
import { Blasts } from './raid/Blast'
import { Signals } from './raid/Signals'
import { Bars } from './raid/Bars'
import { Shatters } from './raid/Shatter'
import { Veil } from './raid/Veil'
import { Warm } from './raid/Warm'
import { Surge } from './raid/Surge'
import { Show } from './raid/Show'
import { Stage } from './raid/Stage'
import { Sound } from './raid/sound'
import { Venue } from './raid/Venue'
import { Ground, SkyFight } from './raid/SkyFight'

export interface WorldProps {
  position?: [number, number, number]
  scale?: number
  /** 開発用: スポーン地点を置かない */
  noSpawn?: boolean
}

/**
 * レイドボス戦。巨獣の襲来から、運用AI nez-awas との3系統の攻防へ。
 * 仕様は design/world.md、ギミックと時間割は src/raid/content.ts、数字は design/balance.json。
 */
export const World: React.FC<WorldProps> = ({ position = [0, 0, 0], scale = 1, noSpawn = false }) => {
  return (
    <group position={position} scale={scale}>
      <WorldLayer>
        <Sky />
        <Stage />
        <SkyFight />
        <Ground><Places /><Venue /></Ground>
        <Bosses />
        <Gimmicks />
        <Blasts />
        <Shatters />
        <Surge />
        <Warm />
        <Ground><Signals /><Show /><ElementField /><AllyPads /><Companions /></Ground>
        <Relics />
        <Held />
        <LocalView><Focus /></LocalView>
        <LocalView><Impact /><AttackArc /><Veil /><Bars /></LocalView>
        <Practice />
        <LocalView><Clash /></LocalView>
        <LocalView><Moments /><CutIn /></LocalView>
        <Guide hidden={inClash}/>
        <Revivers />
        <LocalTraps />
        <RoomSync />
        <LoadingVeil />
        <AvatarHide />
      </WorldLayer>
      <ViewHooks />
      <Director />
      <Combat />
      <DebuffEngine />
      <Sound />
      {!noSpawn && <SpawnPoint position={SPAWN} yaw={0} />}
    </group>
  )
}
