import { EAR_HISTORY } from './ear'
import { NOSE_HISTORY } from './nose'
import { THROAT_HISTORY } from './throat'
import { HistorySchema } from './types'

export const HISTORY_SCHEMAS: Record<string, HistorySchema> = {
  ear: EAR_HISTORY,
  nose: NOSE_HISTORY,
  throat: THROAT_HISTORY,
}

export type AnatomicalRegion = HistorySchema['region']

export const ANATOMICAL_REGIONS: AnatomicalRegion[] = ['ear', 'nose', 'throat']

export function isAnatomicalRegion(value: unknown): value is AnatomicalRegion {
  return typeof value === 'string' && (ANATOMICAL_REGIONS as string[]).includes(value)
}
