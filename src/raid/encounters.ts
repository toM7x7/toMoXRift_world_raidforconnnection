import { raid } from './director'
import { speciesOf } from './species'

/** 観戦席の下見もロビーの選択に追従する。試合の途中で差し替えない。 */
export function currentSpecies() {
  return speciesOf(raid.b.status==='idle' ? raid.preview : raid.b.species)
}
