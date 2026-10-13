export interface SymptomDetailField {
  id: string
  label: string
  type: 'single_select' | 'multi_select'
  options: string[]
}
export interface Symptom {
  id: string
  label: string
  details: SymptomDetailField[]
}
export interface HistorySchema {
  region: 'ear' | 'nose' | 'throat'
  chief_complaints: Symptom[]
}
