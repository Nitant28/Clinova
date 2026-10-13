import { EAR_HISTORY } from './ear'
import { NOSE_HISTORY } from './nose'
import { HistorySchema } from './types'

export const HISTORY_SCHEMAS: Record<string, HistorySchema> = {
  ear: EAR_HISTORY,
  nose: NOSE_HISTORY,
}
