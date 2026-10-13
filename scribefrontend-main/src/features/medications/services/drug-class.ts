export function classifyDrugClass(name: string): string | null {
  const n = name.trim().toLowerCase()
  if (!n) return null
  if (n.includes('amoxicillin') || n.includes('ciprofloxacin') || n.includes('azithromycin')) return 'antibiotic'
  if (n.includes('prednisolone') || n.includes('dexamethasone')) return 'corticosteroid'
  if (n.includes('cetirizine') || n.includes('levocetirizine') || n.includes('fexofenadine')) return 'antihistamine'
  if (n.includes('xylometazoline') || n.includes('oxymetazoline')) return 'decongestant'
  return null
}
