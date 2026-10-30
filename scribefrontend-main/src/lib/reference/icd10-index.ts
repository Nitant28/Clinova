import { promises as fs } from 'fs'
import path from 'path'

// The 10 MB catalogue is read from disk on first use instead of being bundled into a route:
// bundling it made every compile slow and every cold start parse it before auth even ran.
// Every route that calls loadIcd10Index() needs this file in next.config.mjs outputFileTracingIncludes.
const ICD_DATA_PATH = path.join(process.cwd(), 'data', 'icd', 'icd10cm_codes_2022-2.json')

export interface ICD10Entry {
  code: string
  name: string
}

export interface IndexedEntry extends ICD10Entry {
  codeLower: string
  nameLower: string
  words: string[] // meaningful words (len ≥ 3) from the description
}

export function buildIcd10Index(rawCodes: { code: string; description: string }[]): IndexedEntry[] {
  return rawCodes
    .map((e) => {
      const nameLower = e.description.toLowerCase()
      return {
        code: e.code,
        name: e.description,
        codeLower: e.code.toLowerCase(),
        nameLower,
        words: nameLower.split(/[\s,\-()/;:]+/).filter((w) => w.length >= 3),
      }
    })
    .sort((a, b) => a.code.localeCompare(b.code))
}

let indexPromise: Promise<IndexedEntry[]> | null = null

/** Loads and indexes the catalogue once per server instance; a failed load is retried on the next request. */
export function loadIcd10Index(): Promise<IndexedEntry[]> {
  if (!indexPromise) {
    indexPromise = fs
      .readFile(ICD_DATA_PATH, 'utf8')
      .then((text) => buildIcd10Index(JSON.parse(text)))
      .catch((err) => {
        indexPromise = null
        throw err
      })
  }
  return indexPromise
}
