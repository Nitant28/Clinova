import { compositionFrom, genericFromComposition, loadCatalogue, parseCatalogueCsv, parseCsvLine, searchCatalogue } from '@/features/medications/catalogue'
import { incompletePrescriptions, parsePrescriptions, formatPrescriptionsForNote } from '@/features/medications/prescription'

const CSV = [
  'id,name,price(₹),Is_discontinued,manufacturer_name,type,pack_size_label,short_composition1,short_composition2',
  '1,Augmentin 625 Duo Tablet,223.42,FALSE,Glaxo SmithKline Pharmaceuticals Ltd,allopathy,strip of 10 tablets,Amoxycillin  (500mg) ,  Clavulanic Acid (125mg)',
  '2,"Albacof-D Syrup No Alcohol, Sugar Free",85,FALSE,Aeon Pharma Pvt Ltd,allopathy,bottle of 100 ml Syrup,Phenylephrine (5mg/5ml) , Chlorpheniramine Maleate (2mg/5ml) ',
  '3,Oldbrand Tablet,10,TRUE,Gone Ltd,allopathy,strip,Paracetamol (500mg),',
  '4,Augmentin Duo Oral Suspension,100,FALSE,Glaxo SmithKline Pharmaceuticals Ltd,allopathy,bottle of 30 ml,Amoxycillin (200mg/5ml),Clavulanic Acid (28.5mg/5ml)',
].join('\n')

describe('CSV parsing', () => {
  it('handles quoted fields containing commas', () => {
    expect(parseCsvLine('2,"A, B",3')).toEqual(['2', 'A, B', '3'])
    expect(parseCsvLine('1,"say ""hi""",x')).toEqual(['1', 'say "hi"', 'x'])
  })

  it('normalises composition and derives ingredient names', () => {
    const comp = compositionFrom('Amoxycillin  (500mg) ', '  Clavulanic Acid (125mg)')
    expect(comp).toBe('Amoxycillin (500mg) + Clavulanic Acid (125mg)')
    expect(genericFromComposition(comp)).toBe('Amoxycillin + Clavulanic Acid')
  })

  it('excludes discontinued products', () => {
    const rows = parseCatalogueCsv(CSV)
    expect(rows.map((r) => r.brand_name)).not.toContain('Oldbrand Tablet')
    expect(rows.map((r) => r.brand_name)).toContain('Albacof-D Syrup No Alcohol, Sugar Free')
  })
})

describe('searchCatalogue', () => {
  const rows = parseCatalogueCsv(CSV)

  it('ranks brand prefix matches first and also matches by ingredient', () => {
    const byBrand = searchCatalogue(rows, 'augmentin')
    expect(byBrand[0].brand_name).toMatch(/^Augmentin/)
    const byIngredient = searchCatalogue(rows, 'chlorpheniramine')
    expect(byIngredient.map((r) => r.brand_name)).toEqual(['Albacof-D Syrup No Alcohol, Sugar Free'])
  })

  it('returns no dosing information (the dataset has none)', () => {
    const [first] = searchCatalogue(rows, 'augmentin')
    expect(Object.keys(first)).not.toEqual(expect.arrayContaining(['default_dosage']))
  })

  it('ignores 1-character queries', () => {
    expect(searchCatalogue(rows, 'a')).toEqual([])
  })
})

describe('bundled catalogue file', () => {
  it('loads the real dataset and finds common ENT medicines', async () => {
    const rows = await loadCatalogue()
    expect(rows.length).toBeGreaterThan(100_000)
    expect(searchCatalogue(rows, 'azithral').length).toBeGreaterThan(0)
  }, 30_000)
})

describe('prescriptions', () => {
  it('reads legacy JSON without inventing doses', () => {
    const items = parsePrescriptions(JSON.stringify([{ id: 'x', name: 'Calpol', dosage: '', frequency: '' }]))
    expect(items[0].dose).toBe('')
    expect(incompletePrescriptions(items)).toHaveLength(1)
  })

  it('reads plain-text legacy lines as free-text rows with empty dose fields', () => {
    const items = parsePrescriptions('Augmentin 625 — Amoxicillin\nCetzine')
    expect(items).toHaveLength(2)
    expect(items.every((i) => i.dose === '' && i.frequency === '' && i.catalogue === 'free_text')).toBe(true)
  })

  it('formats the note with provenance of rule-derived doses', () => {
    const text = formatPrescriptionsForNote([
      { id: '1', name: 'Testamol syrup', composition: 'Testamol (100mg/5ml)', manufacturer: null, catalogue: 'free_text', dose: '6 ml', route: 'Oral', frequency: 'QID', duration: '3 days', instructions: '', dose_source: 'rule:test' },
    ])
    expect(text).toContain('6 ml, Oral, QID, for 3 days')
    expect(text).toContain('approved rule, verified by doctor')
  })
})
