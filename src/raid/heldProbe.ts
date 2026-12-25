/** 手に持った装備の、いまの様子（書くのは Held.tsx）。view＝eye（目の前）・body（体）・vr・''（出していない）。tip＝光の出る所 */
import { Vector3 } from 'three'
import type { CardId } from './content'

export const heldProbe = { view: '' as '' | 'eye' | 'body' | 'vr', card: 'user' as CardId, tip: new Vector3(), rigs: 0, state: '', text: '' }
