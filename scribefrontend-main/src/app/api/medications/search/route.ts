import { NextResponse } from 'next/server'

export interface MedicationResult {
  id: string
  brand_name: string
  generic_name: string | null
  composition: string | null
  default_dosage: string | null
  default_frequency: string | null
  default_duration: string | null
}

const COMMON_ENT_MEDICATIONS: MedicationResult[] = [
  {
    id: 'med-1',
    brand_name: 'Augmentin 625 Duo',
    generic_name: 'Amoxicillin + Clavulanic Acid',
    composition: 'Amoxicillin (500mg) + Clavulanic Acid (125mg)',
    default_dosage: '1 tablet 625mg',
    default_frequency: 'Twice daily (BD) after meals',
    default_duration: '5 days',
  },
  {
    id: 'med-2',
    brand_name: 'Azithral 500',
    generic_name: 'Azithromycin',
    composition: 'Azithromycin (500mg)',
    default_dosage: '1 tablet 500mg',
    default_frequency: 'Once daily (OD) before food',
    default_duration: '3 days',
  },
  {
    id: 'med-3',
    brand_name: 'Allegra 120mg',
    generic_name: 'Fexofenadine Hydrochloride',
    composition: 'Fexofenadine (120mg)',
    default_dosage: '1 tablet 120mg',
    default_frequency: 'Once daily (OD) at bedtime',
    default_duration: '10 days',
  },
  {
    id: 'med-4',
    brand_name: 'Ciplox Otic Ear Drops',
    generic_name: 'Ciprofloxacin Ear Drops',
    composition: 'Ciprofloxacin (0.3% w/v)',
    default_dosage: '3 - 4 drops in affected ear',
    default_frequency: 'Thrice daily (TDS)',
    default_duration: '7 days',
  },
  {
    id: 'med-5',
    brand_name: 'Candibiotic Ear Drops',
    generic_name: 'Chloramphenicol + Clotrimazole + Beclomethasone + Lignocaine',
    composition: 'Chloramphenicol (5%) + Clotrimazole (1%) + Beclomethasone (0.025%) + Lignocaine (2%)',
    default_dosage: '4 drops in affected ear',
    default_frequency: '4 times daily (QID)',
    default_duration: '7 days',
  },
  {
    id: 'med-6',
    brand_name: 'Otrivin Adult Nasal Drops',
    generic_name: 'Xylometazoline Hydrochloride',
    composition: 'Xylometazoline (0.1% w/v)',
    default_dosage: '2 drops in each nostril',
    default_frequency: 'Twice daily (BD)',
    default_duration: '5 days (max)',
  },
  {
    id: 'med-7',
    brand_name: 'Flomist Nasal Spray',
    generic_name: 'Fluticasone Propionate Aqueous Spray',
    composition: 'Fluticasone Propionate (50mcg / spray)',
    default_dosage: '2 sprays per nostril',
    default_frequency: 'Once daily in the morning',
    default_duration: '30 days',
  },
  {
    id: 'med-8',
    brand_name: 'Ascoril LS Syrup',
    generic_name: 'Levosalbutamol + Ambroxol + Guaiphenesin',
    composition: 'Levosalbutamol (1mg) + Ambroxol (30mg) + Guaiphenesin (50mg) per 5ml',
    default_dosage: '10 ml syrup',
    default_frequency: 'Thrice daily (TDS)',
    default_duration: '5 days',
  },
  {
    id: 'med-9',
    brand_name: 'Montair LC',
    generic_name: 'Montelukast + Levocetirizine',
    composition: 'Montelukast (10mg) + Levocetirizine (5mg)',
    default_dosage: '1 tablet',
    default_frequency: 'Once daily at night (HS)',
    default_duration: '14 days',
  },
  {
    id: 'med-10',
    brand_name: 'Pantocid 40',
    generic_name: 'Pantoprazole Sodium',
    composition: 'Pantoprazole (40mg)',
    default_dosage: '1 tablet 40mg',
    default_frequency: 'Once daily 30 mins before breakfast (OD)',
    default_duration: '14 days',
  },
  {
    id: 'med-11',
    brand_name: 'Calpol 650',
    generic_name: 'Paracetamol',
    composition: 'Paracetamol (650mg)',
    default_dosage: '1 tablet 650mg',
    default_frequency: 'As needed for fever/pain (PRN, max QID)',
    default_duration: '3 days',
  },
  {
    id: 'med-12',
    brand_name: 'Avil 25',
    generic_name: 'Pheniramine Maleate',
    composition: 'Pheniramine (25mg)',
    default_dosage: '1 tablet 25mg',
    default_frequency: 'Twice daily (BD)',
    default_duration: '5 days',
  },
  {
    id: 'med-13',
    brand_name: 'Oflox-OZ Tablet',
    generic_name: 'Ofloxacin + Ornidazole',
    composition: 'Ofloxacin (200mg) + Ornidazole (500mg)',
    default_dosage: '1 tablet',
    default_frequency: 'Twice daily (BD)',
    default_duration: '5 days',
  },
  {
    id: 'med-14',
    brand_name: 'Dymista Nasal Spray',
    generic_name: 'Azelastine Hydrochloride + Fluticasone Propionate',
    composition: 'Azelastine (137mcg) + Fluticasone (50mcg)',
    default_dosage: '1 spray per nostril',
    default_frequency: 'Twice daily (BD)',
    default_duration: '14 days',
  },
  {
    id: 'med-15',
    brand_name: 'Betadine Gargle 2%',
    generic_name: 'Povidone Iodine',
    composition: 'Povidone Iodine (2% w/v)',
    default_dosage: '10 ml diluted with equal warm water',
    default_frequency: 'Thrice daily (TDS)',
    default_duration: '5 days',
  },
  {
    id: 'med-16',
    brand_name: 'Solivin Saline Nasal Drops',
    generic_name: 'Sodium Chloride Isotonic Solution',
    composition: 'Sodium Chloride (0.9% w/v)',
    default_dosage: '3-4 drops in each nostril',
    default_frequency: '4 times daily (QID)',
    default_duration: '10 days',
  },
  {
    id: 'med-17',
    brand_name: 'Taxim-O 200',
    generic_name: 'Cefixime',
    composition: 'Cefixime (200mg)',
    default_dosage: '1 tablet 200mg',
    default_frequency: 'Twice daily (BD)',
    default_duration: '5 days',
  },
  {
    id: 'med-18',
    brand_name: 'Cetzine 10mg',
    generic_name: 'Cetirizine Dihydrochloride',
    composition: 'Cetirizine (10mg)',
    default_dosage: '1 tablet 10mg',
    default_frequency: 'Once daily at bedtime',
    default_duration: '7 days',
  },
  {
    id: 'med-19',
    brand_name: 'Defcort 6',
    generic_name: 'Deflazacort',
    composition: 'Deflazacort (6mg)',
    default_dosage: '1 tablet 6mg',
    default_frequency: 'Once daily in morning after breakfast',
    default_duration: '5 days',
  },
  {
    id: 'med-20',
    brand_name: 'Mucaine Gel',
    generic_name: 'Oxetacaine + Aluminium Hydroxide + Magnesium Hydroxide',
    composition: 'Oxetacaine (10mg) + Aluminium (291mg) + Magnesium (98mg) per 5ml',
    default_dosage: '10 ml liquid',
    default_frequency: 'Thrice daily after meals',
    default_duration: '7 days',
  },
]

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url)
    const q = searchParams.get('q')?.trim().toLowerCase() ?? ''

    if (!q) {
      return NextResponse.json(COMMON_ENT_MEDICATIONS.slice(0, 10))
    }

    const filtered = COMMON_ENT_MEDICATIONS.filter((m) => {
      const b = m.brand_name.toLowerCase()
      const g = (m.generic_name ?? '').toLowerCase()
      const c = (m.composition ?? '').toLowerCase()
      return b.includes(q) || g.includes(q) || c.includes(q)
    })

    return NextResponse.json(filtered.length > 0 ? filtered : COMMON_ENT_MEDICATIONS.slice(0, 5))
  } catch {
    return NextResponse.json(COMMON_ENT_MEDICATIONS.slice(0, 5))
  }
}
