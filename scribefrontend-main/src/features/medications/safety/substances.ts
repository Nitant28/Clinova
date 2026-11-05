/**
 * Stage 1 — local chemical match. Every medicine (catalogue brand, combination product, or free text) is
 * reduced to canonical active-substance names, so "Augmentin 625 Duo" and "Amoxycillin + Clavulanic Acid"
 * both become ["amoxicillin", "clavulanic acid"]. Canonical names are INN spellings in lower case.
 * Client- and server-safe (no I/O).
 */

/** Salt / ester / hydrate words that do not change the active moiety. */
const SALT_WORDS = new Set([
  'hydrochloride', 'hcl', 'hydrobromide', 'maleate', 'sodium', 'potassium', 'calcium', 'magnesium', 'succinate', 'tartrate',
  'oxalate', 'besylate', 'besilate', 'mesylate', 'mesilate', 'phosphate', 'sulphate', 'sulfate', 'citrate', 'acetate',
  'proxetil', 'medoxomil', 'axetil', 'dipropionate', 'propionate', 'furoate', 'valerate', 'trihydrate', 'monohydrate',
  'dihydrate', 'anhydrous', 'fumarate', 'bitartrate', 'disodium', 'dihydrochloride', 'pivoxil', 'cilexetil', 'xinafoate',
  'bromide', 'chloride', 'lactate', 'gluconate', 'ip', 'bp', 'usp',
])

/** Spelling variants and regional names → canonical INN. */
const SYNONYMS: Record<string, string> = {
  amoxycillin: 'amoxicillin',
  acetaminophen: 'paracetamol',
  chlorpheniramine: 'chlorphenamine',
  cephalexin: 'cefalexin',
  cephadroxil: 'cefadroxil',
  beclomethasone: 'beclometasone',
  albuterol: 'salbutamol',
  levalbuterol: 'levosalbutamol',
  frusemide: 'furosemide',
  glyburide: 'glibenclamide',
  tazobactum: 'tazobactam',
  divalproex: 'valproate',
  'valproic acid': 'valproate',
  'sodium valproate': 'valproate',
  'acetylsalicylic acid': 'aspirin',
  'clavulanate': 'clavulanic acid',
  'co-trimoxazole': 'sulfamethoxazole',
  cotrimoxazole: 'sulfamethoxazole',
  sulphamethoxazole: 'sulfamethoxazole',
  'methyl prednisolone': 'methylprednisolone',
  'dextromethorphan hbr': 'dextromethorphan',
  pethidine: 'meperidine',
  adrenaline: 'epinephrine',
  'nitroglycerin': 'glyceryl trinitrate',
  lignocaine: 'lidocaine',
}

/** Brand names common in Indian ENT practice that free text often uses without a composition. */
const BRAND_HINTS: Record<string, string[]> = {
  augmentin: ['amoxicillin', 'clavulanic acid'],
  crocin: ['paracetamol'],
  dolo: ['paracetamol'],
  calpol: ['paracetamol'],
  combiflam: ['ibuprofen', 'paracetamol'],
  azithral: ['azithromycin'],
  azee: ['azithromycin'],
  zifi: ['cefixime'],
  taxim: ['cefixime'],
  ciplox: ['ciprofloxacin'],
  vertin: ['betahistine'],
  stugeron: ['cinnarizine'],
  stemetil: ['prochlorperazine'],
  domstal: ['domperidone'],
  emeset: ['ondansetron'],
  allegra: ['fexofenadine'],
  montair: ['montelukast'],
  otrivin: ['xylometazoline'],
  sinarest: ['paracetamol', 'phenylephrine', 'chlorphenamine'],
  'wysolone': ['prednisolone'],
  medrol: ['methylprednisolone'],
  zerodol: ['aceclofenac'],
  voveran: ['diclofenac'],
  brufen: ['ibuprofen'],
  nise: ['nimesulide'],
  ultracet: ['tramadol', 'paracetamol'],
  contramal: ['tramadol'],
  ecosprin: ['aspirin'],
  disprin: ['aspirin'],
  pan: ['pantoprazole'],
  rantac: ['ranitidine'],
  claribid: ['clarithromycin'],
  flagyl: ['metronidazole'],
  forcan: ['fluconazole'],
  candid: ['clotrimazole'],
  soframycin: ['framycetin'],
  neosporin: ['neomycin'],
  genticyn: ['gentamicin'],
}

function stripSalts(name: string): string {
  const words = name.split(' ').filter((w) => !SALT_WORDS.has(w))
  return words.join(' ')
}

/** "Amoxycillin  (500mg)" → "amoxicillin"; "Chlorpheniramine Maleate" → "chlorphenamine". */
export function normalizeSubstance(raw: string): string {
  let s = raw
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b\d+(\.\d+)?\s*(mg|mcg|µg|g|ml|iu|%|w\/v|w\/w|v\/v)\b/g, ' ')
    .replace(/[^a-z0-9\- ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (SYNONYMS[s]) return SYNONYMS[s]
  s = stripSalts(s)
  return SYNONYMS[s] ?? s
}

/** "Amoxycillin (500mg) + Clavulanic Acid (125mg)" → ["amoxicillin", "clavulanic acid"]. */
export function substancesFromComposition(composition: string | null | undefined): string[] {
  if (!composition) return []
  const out = new Set<string>()
  for (const part of composition.split(/\s*\+\s*|\s*,\s*|\s+and\s+/i)) {
    const n = normalizeSubstance(part)
    if (n.length >= 3) out.add(n)
  }
  return Array.from(out)
}

const wordRe = (term: string) => new RegExp(`(^|[^a-z])${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z]|$)`)

/**
 * Finds known substances named in free text ("Amoxicillin 500", "Crocin 650 as needed"). Only names in
 * `known` (the reference vocabulary) and brand hints are recognised, so ordinary words never match.
 */
export function substancesFromText(text: string | null | undefined, known: Iterable<string>): string[] {
  if (!text) return []
  const t = ` ${text.toLowerCase().replace(/[^a-z0-9\- ]+/g, ' ').replace(/\s+/g, ' ')} `
  const out = new Set<string>()
  for (const name of known) if (name.length >= 4 && wordRe(name).test(t)) out.add(name)
  for (const [variant, canonical] of Object.entries(SYNONYMS)) if (wordRe(variant).test(t)) out.add(canonical)
  for (const [brand, subs] of Object.entries(BRAND_HINTS)) if (wordRe(brand).test(t)) subs.forEach((s) => out.add(s))
  return Array.from(out)
}

/** US label names (openFDA) for the few canonical INN names that differ. */
export const US_NAMES: Record<string, string> = {
  paracetamol: 'acetaminophen',
  chlorphenamine: 'chlorpheniramine',
  salbutamol: 'albuterol',
  levosalbutamol: 'levalbuterol',
  glibenclamide: 'glyburide',
  epinephrine: 'epinephrine',
  beclometasone: 'beclomethasone',
  cefalexin: 'cephalexin',
  furosemide: 'furosemide',
  'glyceryl trinitrate': 'nitroglycerin',
}
