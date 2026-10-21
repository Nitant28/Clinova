import { promises as fs } from 'fs'
import path from 'path'
import { validateRule, type DosingRule } from './engine'

export const DOSING_RULES_PATH = path.join(process.cwd(), 'data', 'medications', 'dosing-rules.json')

export type LoadedRules = { rules: DosingRule[]; rejected: string[] }

/** Loads clinically approved rules. Unapproved or malformed rules are excluded, never "fixed up". */
export async function loadApprovedDosingRules(): Promise<LoadedRules> {
  let raw: unknown
  try {
    raw = JSON.parse(await fs.readFile(DOSING_RULES_PATH, 'utf8'))
  } catch {
    return { rules: [], rejected: [] }
  }
  const list = raw && typeof raw === 'object' && Array.isArray((raw as { rules?: unknown }).rules) ? (raw as { rules: unknown[] }).rules : []
  const rules: DosingRule[] = []
  const rejected: string[] = []
  for (const candidate of list) {
    if (validateRule(candidate)) rules.push(candidate)
    else rejected.push(typeof (candidate as { id?: unknown })?.id === 'string' ? (candidate as { id: string }).id : '(no id)')
  }
  return { rules, rejected }
}
