/**
 * Clinical reference rules for prescription safety checks. Data only — the engine (./engine.ts) applies it.
 *
 * Curated from widely documented, label-level interactions and contraindications (national formularies,
 * regulator product labels, Beers criteria). It is deliberately conservative and NOT exhaustive: the live
 * label lookup (./providers) adds coverage, and a clinician/pharmacist must review this file before each
 * release. Bump REFERENCE_VERSION whenever a rule changes; the version is stored with every signed report.
 */

export const REFERENCE_VERSION = '2026.11-1'

export type Severity = 'HIGH' | 'MEDIUM' | 'LOW'

/** Drug groups. Members are canonical substance names (see ./substances.ts). */
export const CLASSES: Record<string, { label: string; members: string[] }> = {
  nsaid: {
    label: 'NSAIDs',
    members: [
      'aceclofenac', 'diclofenac', 'ibuprofen', 'naproxen', 'nimesulide', 'etoricoxib', 'ketorolac', 'mefenamic acid', 'aspirin',
      'lornoxicam', 'piroxicam', 'indomethacin', 'celecoxib', 'flurbiprofen', 'ketoprofen', 'dexketoprofen', 'etodolac', 'meloxicam',
      'diflunisal', 'tenoxicam', 'zaltoprofen',
    ],
  },
  vka: { label: 'vitamin K antagonists', members: ['warfarin', 'acenocoumarol'] },
  doac: { label: 'direct oral anticoagulants', members: ['rivaroxaban', 'apixaban', 'dabigatran', 'edoxaban'] },
  antiplatelet: { label: 'antiplatelets', members: ['clopidogrel', 'prasugrel', 'ticagrelor'] },
  strong_cyp3a4_inhibitor: {
    label: 'strong CYP3A4 inhibitors',
    members: ['clarithromycin', 'erythromycin', 'ketoconazole', 'itraconazole', 'voriconazole', 'posaconazole', 'ritonavir'],
  },
  macrolide: { label: 'macrolides', members: ['clarithromycin', 'erythromycin', 'azithromycin', 'roxithromycin'] },
  fluoroquinolone: {
    label: 'fluoroquinolones',
    members: ['ciprofloxacin', 'ofloxacin', 'levofloxacin', 'moxifloxacin', 'norfloxacin', 'gatifloxacin', 'prulifloxacin', 'sparfloxacin'],
  },
  azole_antifungal: { label: 'azole antifungals', members: ['fluconazole', 'itraconazole', 'ketoconazole', 'voriconazole', 'posaconazole'] },
  statin_cyp3a4: { label: 'statins metabolised by CYP3A4', members: ['simvastatin', 'lovastatin'] },
  ssri_snri: {
    label: 'SSRIs/SNRIs',
    members: ['fluoxetine', 'sertraline', 'escitalopram', 'citalopram', 'paroxetine', 'fluvoxamine', 'venlafaxine', 'desvenlafaxine', 'duloxetine'],
  },
  maoi: { label: 'MAO inhibitors', members: ['selegiline', 'rasagiline', 'phenelzine', 'tranylcypromine', 'moclobemide', 'isocarboxazid'] },
  opioid: {
    label: 'opioids',
    members: ['tramadol', 'tapentadol', 'codeine', 'morphine', 'oxycodone', 'fentanyl', 'pentazocine', 'buprenorphine', 'methadone', 'hydrocodone'],
  },
  benzodiazepine: {
    label: 'benzodiazepines',
    members: ['alprazolam', 'clonazepam', 'diazepam', 'lorazepam', 'chlordiazepoxide', 'etizolam', 'clobazam', 'midazolam', 'nitrazepam'],
  },
  sedating_antihistamine: {
    label: 'sedating antihistamines',
    members: ['chlorphenamine', 'promethazine', 'hydroxyzine', 'cyproheptadine', 'doxylamine', 'diphenhydramine', 'pheniramine', 'dimenhydrinate', 'triprolidine'],
  },
  systemic_corticosteroid: {
    label: 'systemic corticosteroids',
    members: ['prednisolone', 'methylprednisolone', 'dexamethasone', 'deflazacort', 'betamethasone', 'hydrocortisone', 'prednisone'],
  },
  qt_prolonging: {
    label: 'QT-prolonging drugs',
    members: [
      'domperidone', 'ondansetron', 'azithromycin', 'clarithromycin', 'erythromycin', 'levofloxacin', 'moxifloxacin', 'hydroxyzine',
      'haloperidol', 'citalopram', 'escitalopram', 'amiodarone', 'hydroxychloroquine', 'chloroquine', 'fluconazole', 'methadone', 'sotalol',
    ],
  },
  aminoglycoside: {
    label: 'aminoglycosides',
    members: ['gentamicin', 'amikacin', 'tobramycin', 'neomycin', 'framycetin', 'streptomycin', 'netilmicin', 'kanamycin'],
  },
  loop_diuretic: { label: 'loop diuretics', members: ['furosemide', 'torasemide', 'bumetanide'] },
  raas: {
    label: 'ACE inhibitors / ARBs',
    members: [
      'ramipril', 'enalapril', 'lisinopril', 'perindopril', 'captopril', 'telmisartan', 'losartan', 'olmesartan', 'valsartan', 'irbesartan', 'candesartan',
    ],
  },
  potassium_raising: { label: 'potassium-sparing diuretics / potassium', members: ['spironolactone', 'eplerenone', 'amiloride', 'triamterene', 'potassium chloride'] },
  ppi_cyp2c19: { label: 'omeprazole / esomeprazole', members: ['omeprazole', 'esomeprazole'] },
  ppi: { label: 'proton-pump inhibitors', members: ['omeprazole', 'esomeprazole', 'pantoprazole', 'rabeprazole', 'lansoprazole', 'dexlansoprazole'] },
  antihistamine: {
    label: 'antihistamines',
    members: [
      'cetirizine', 'levocetirizine', 'fexofenadine', 'loratadine', 'desloratadine', 'bilastine', 'ebastine', 'rupatadine', 'olopatadine',
      'chlorphenamine', 'promethazine', 'hydroxyzine', 'cyproheptadine', 'doxylamine', 'diphenhydramine', 'pheniramine', 'triprolidine',
    ],
  },
  sympathomimetic_decongestant: { label: 'oral decongestants', members: ['pseudoephedrine', 'phenylephrine', 'ephedrine'] },
  beta_blocker_nonselective: { label: 'non-selective beta-blockers', members: ['propranolol', 'carvedilol', 'sotalol', 'timolol'] },
  nitrate: { label: 'nitrates', members: ['isosorbide mononitrate', 'isosorbide dinitrate', 'glyceryl trinitrate', 'nicorandil'] },
  pde5_inhibitor: { label: 'PDE-5 inhibitors', members: ['sildenafil', 'tadalafil', 'vardenafil'] },
  penicillin: {
    label: 'penicillins',
    members: [
      'amoxicillin', 'ampicillin', 'cloxacillin', 'dicloxacillin', 'flucloxacillin', 'piperacillin', 'benzylpenicillin', 'phenoxymethylpenicillin',
      'benzathine penicillin', 'penicillin',
    ],
  },
  cephalosporin: {
    label: 'cephalosporins',
    members: [
      'cefixime', 'cefuroxime', 'cefpodoxime', 'ceftriaxone', 'cefalexin', 'cefadroxil', 'cefoperazone', 'ceftazidime', 'cefdinir', 'cefprozil',
      'cefazolin', 'cefepime', 'cefotaxime', 'cefaclor',
    ],
  },
  carbapenem: { label: 'carbapenems', members: ['meropenem', 'imipenem', 'ertapenem', 'doripenem'] },
  sulfonamide_antibiotic: { label: 'sulfonamide antibiotics', members: ['sulfamethoxazole', 'sulfadiazine'] },
  tetracycline: { label: 'tetracyclines', members: ['doxycycline', 'minocycline', 'tetracycline'] },
  polyvalent_cation: {
    label: 'antacids / iron / calcium / zinc',
    members: ['aluminium hydroxide', 'magnesium hydroxide', 'magaldrate', 'calcium carbonate', 'ferrous sulfate', 'ferrous fumarate', 'zinc', 'sucralfate'],
  },
}

/** "nsaid" or "class:nsaid" refer to a class; anything else is a substance. */
export type Ref = string

export type InteractionRule = {
  id: string
  a: Ref
  b: Ref
  severity: Severity
  /** What happens, in one line. */
  risk: string
  /** What the prescriber should do. */
  action: string
  /** Rule applies only when both drugs act systemically (not ear/nose drops, topical, gargles). */
  systemicOnly?: boolean
}

export const INTERACTIONS: InteractionRule[] = [
  // --- HIGH: contraindicated / avoid ---
  { id: 'macrolide-statin', a: 'class:strong_cyp3a4_inhibitor', b: 'class:statin_cyp3a4', severity: 'HIGH', systemicOnly: true, risk: 'Large rise in statin levels — rhabdomyolysis risk.', action: 'Do not combine. Withhold the statin during the course or choose another antibiotic/antifungal.' },
  { id: 'domperidone-cyp3a4', a: 'domperidone', b: 'class:strong_cyp3a4_inhibitor', severity: 'HIGH', systemicOnly: true, risk: 'Domperidone levels rise sharply — QT prolongation and arrhythmia.', action: 'Contraindicated. Use a different antiemetic/prokinetic or a different anti-infective.' },
  { id: 'vka-nsaid', a: 'class:vka', b: 'class:nsaid', severity: 'HIGH', systemicOnly: true, risk: 'Serious bleeding risk (anticoagulant + NSAID).', action: 'Avoid. Use paracetamol for pain; if unavoidable, add gastroprotection and check INR.' },
  { id: 'doac-nsaid', a: 'class:doac', b: 'class:nsaid', severity: 'HIGH', systemicOnly: true, risk: 'Serious bleeding risk (anticoagulant + NSAID).', action: 'Avoid. Use paracetamol for pain.' },
  { id: 'vka-metronidazole', a: 'class:vka', b: 'metronidazole', severity: 'HIGH', systemicOnly: true, risk: 'Metronidazole markedly raises INR — bleeding.', action: 'Avoid, or reduce the anticoagulant dose and check INR within 3–5 days.' },
  { id: 'vka-azole', a: 'class:vka', b: 'class:azole_antifungal', severity: 'HIGH', systemicOnly: true, risk: 'Azole antifungals markedly raise INR — bleeding.', action: 'Avoid systemic azoles, or monitor INR closely and reduce the anticoagulant dose.' },
  { id: 'methotrexate-nsaid', a: 'methotrexate', b: 'class:nsaid', severity: 'HIGH', systemicOnly: true, risk: 'NSAIDs reduce methotrexate clearance — bone-marrow and renal toxicity.', action: 'Avoid. Use paracetamol; if needed, monitor blood counts and renal function.' },
  { id: 'methotrexate-cotrimoxazole', a: 'methotrexate', b: 'sulfamethoxazole', severity: 'HIGH', systemicOnly: true, risk: 'Additive antifolate effect — severe marrow suppression.', action: 'Do not combine. Choose another antibiotic.' },
  { id: 'tramadol-serotonergic', a: 'tramadol', b: 'class:ssri_snri', severity: 'HIGH', systemicOnly: true, risk: 'Serotonin syndrome and seizure risk.', action: 'Avoid. Use a non-serotonergic analgesic.' },
  { id: 'maoi-serotonergic', a: 'class:maoi', b: 'class:ssri_snri', severity: 'HIGH', systemicOnly: true, risk: 'Serotonin syndrome — potentially fatal.', action: 'Contraindicated.' },
  { id: 'maoi-tramadol', a: 'class:maoi', b: 'tramadol', severity: 'HIGH', systemicOnly: true, risk: 'Serotonin syndrome and seizures.', action: 'Contraindicated.' },
  { id: 'maoi-dextromethorphan', a: 'class:maoi', b: 'dextromethorphan', severity: 'HIGH', systemicOnly: true, risk: 'Serotonin syndrome.', action: 'Contraindicated. Choose another antitussive.' },
  { id: 'maoi-decongestant', a: 'class:maoi', b: 'class:sympathomimetic_decongestant', severity: 'HIGH', systemicOnly: true, risk: 'Hypertensive crisis.', action: 'Contraindicated. Use saline or a short course of topical decongestant instead.' },
  { id: 'linezolid-serotonergic', a: 'linezolid', b: 'class:ssri_snri', severity: 'HIGH', systemicOnly: true, risk: 'Serotonin syndrome (linezolid is an MAO inhibitor).', action: 'Avoid, or stop the antidepressant and monitor closely.' },
  { id: 'opioid-benzodiazepine', a: 'class:opioid', b: 'class:benzodiazepine', severity: 'HIGH', systemicOnly: true, risk: 'Profound sedation and respiratory depression.', action: 'Avoid. If unavoidable, lowest doses, shortest duration, counsel the patient.' },
  { id: 'cipro-tizanidine', a: 'ciprofloxacin', b: 'tizanidine', severity: 'HIGH', systemicOnly: true, risk: 'Tizanidine levels rise ~10-fold — hypotension and sedation.', action: 'Contraindicated. Choose another antibiotic.' },
  { id: 'cipro-theophylline', a: 'ciprofloxacin', b: 'theophylline', severity: 'HIGH', systemicOnly: true, risk: 'Theophylline toxicity — seizures, arrhythmia.', action: 'Avoid, or reduce theophylline and monitor levels.' },
  { id: 'aminoglycoside-loop', a: 'class:aminoglycoside', b: 'class:loop_diuretic', severity: 'HIGH', systemicOnly: true, risk: 'Additive ototoxicity and nephrotoxicity — permanent hearing loss.', action: 'Avoid. If essential, monitor hearing and renal function.' },
  { id: 'clarithromycin-colchicine', a: 'clarithromycin', b: 'colchicine', severity: 'HIGH', systemicOnly: true, risk: 'Fatal colchicine toxicity reported.', action: 'Contraindicated. Choose another antibiotic.' },
  { id: 'pde5-nitrate', a: 'class:pde5_inhibitor', b: 'class:nitrate', severity: 'HIGH', systemicOnly: true, risk: 'Severe, potentially fatal hypotension.', action: 'Contraindicated.' },
  { id: 'ketorolac-nsaid', a: 'ketorolac', b: 'class:nsaid', severity: 'HIGH', systemicOnly: true, risk: 'Ketorolac with another NSAID — GI bleeding and renal injury.', action: 'Contraindicated. Use one NSAID only.' },

  // --- MEDIUM: monitor / adjust ---
  { id: 'amlodipine-simvastatin', a: 'amlodipine', b: 'simvastatin', severity: 'MEDIUM', systemicOnly: true, risk: 'Amlodipine raises simvastatin exposure.', action: 'Limit simvastatin to 20 mg daily.' },
  { id: 'macrolide-atorvastatin', a: 'class:strong_cyp3a4_inhibitor', b: 'atorvastatin', severity: 'MEDIUM', systemicOnly: true, risk: 'Raised atorvastatin levels — myopathy risk.', action: 'Limit atorvastatin dose or pause it during the course.' },
  { id: 'domperidone-qt', a: 'domperidone', b: 'class:qt_prolonging', severity: 'MEDIUM', systemicOnly: true, risk: 'Additive QT prolongation.', action: 'Avoid the combination where possible; use the lowest dose for the shortest time.' },
  { id: 'qt-qt', a: 'class:qt_prolonging', b: 'class:qt_prolonging', severity: 'MEDIUM', systemicOnly: true, risk: 'Additive QT prolongation.', action: 'Avoid in patients with heart disease or electrolyte imbalance; consider an ECG.' },
  { id: 'vka-macrolide', a: 'class:vka', b: 'class:macrolide', severity: 'MEDIUM', systemicOnly: true, risk: 'INR may rise.', action: 'Check INR within a week of starting.' },
  { id: 'vka-fluoroquinolone', a: 'class:vka', b: 'class:fluoroquinolone', severity: 'MEDIUM', systemicOnly: true, risk: 'INR may rise.', action: 'Check INR within a week of starting.' },
  { id: 'vka-antiplatelet', a: 'class:vka', b: 'class:antiplatelet', severity: 'MEDIUM', systemicOnly: true, risk: 'Increased bleeding risk.', action: 'Only if both are indicated; monitor for bleeding.' },
  { id: 'nsaid-antiplatelet', a: 'class:nsaid', b: 'class:antiplatelet', severity: 'MEDIUM', systemicOnly: true, risk: 'Increased GI bleeding risk.', action: 'Prefer paracetamol; otherwise add a PPI.' },
  { id: 'nsaid-steroid', a: 'class:nsaid', b: 'class:systemic_corticosteroid', severity: 'MEDIUM', systemicOnly: true, risk: 'Increased GI ulceration and bleeding.', action: 'Add gastroprotection or avoid the NSAID.' },
  { id: 'nsaid-ssri', a: 'class:nsaid', b: 'class:ssri_snri', severity: 'MEDIUM', systemicOnly: true, risk: 'Increased GI bleeding risk.', action: 'Prefer paracetamol; otherwise add a PPI.' },
  { id: 'nsaid-raas', a: 'class:nsaid', b: 'class:raas', severity: 'MEDIUM', systemicOnly: true, risk: 'Reduced antihypertensive effect and risk of acute kidney injury.', action: 'Short course only; check BP and renal function in at-risk patients.' },
  { id: 'nsaid-lithium', a: 'class:nsaid', b: 'lithium', severity: 'MEDIUM', systemicOnly: true, risk: 'Lithium levels rise — toxicity.', action: 'Avoid, or monitor lithium levels.' },
  { id: 'nsaid-nsaid', a: 'class:nsaid', b: 'class:nsaid', severity: 'MEDIUM', systemicOnly: true, risk: 'Two NSAIDs together — no added benefit, more GI and renal harm.', action: 'Use one NSAID only.' },
  { id: 'fq-steroid', a: 'class:fluoroquinolone', b: 'class:systemic_corticosteroid', severity: 'MEDIUM', systemicOnly: true, risk: 'Increased risk of tendinitis and tendon rupture.', action: 'Counsel the patient to stop and report tendon pain; avoid in the elderly.' },
  { id: 'fq-nsaid', a: 'class:fluoroquinolone', b: 'class:nsaid', severity: 'MEDIUM', systemicOnly: true, risk: 'Lowered seizure threshold.', action: 'Use with caution in patients with epilepsy.' },
  { id: 'macrolide-theophylline', a: 'class:strong_cyp3a4_inhibitor', b: 'theophylline', severity: 'MEDIUM', systemicOnly: true, risk: 'Theophylline levels rise.', action: 'Monitor for toxicity; consider azithromycin instead.' },
  { id: 'clarithromycin-digoxin', a: 'clarithromycin', b: 'digoxin', severity: 'MEDIUM', systemicOnly: true, risk: 'Digoxin levels rise — toxicity.', action: 'Monitor digoxin levels or choose another antibiotic.' },
  { id: 'clopidogrel-omeprazole', a: 'clopidogrel', b: 'class:ppi_cyp2c19', severity: 'MEDIUM', systemicOnly: true, risk: 'Reduced antiplatelet effect of clopidogrel.', action: 'Prefer pantoprazole or rabeprazole.' },
  { id: 'raas-potassium', a: 'class:raas', b: 'class:potassium_raising', severity: 'MEDIUM', systemicOnly: true, risk: 'Hyperkalaemia.', action: 'Check potassium and renal function.' },
  { id: 'cns-depressants', a: 'class:sedating_antihistamine', b: 'class:benzodiazepine', severity: 'MEDIUM', systemicOnly: true, risk: 'Additive sedation and psychomotor impairment.', action: 'Warn about driving; use a non-sedating antihistamine.' },
  { id: 'opioid-antihistamine', a: 'class:opioid', b: 'class:sedating_antihistamine', severity: 'MEDIUM', systemicOnly: true, risk: 'Additive sedation and respiratory depression.', action: 'Use a non-sedating antihistamine.' },
  { id: 'dextromethorphan-ssri', a: 'dextromethorphan', b: 'class:ssri_snri', severity: 'MEDIUM', systemicOnly: true, risk: 'Serotonin toxicity (especially fluoxetine/paroxetine).', action: 'Avoid, or use a different antitussive.' },
  { id: 'decongestant-betablocker', a: 'class:sympathomimetic_decongestant', b: 'class:beta_blocker_nonselective', severity: 'MEDIUM', systemicOnly: true, risk: 'Raised blood pressure.', action: 'Prefer saline or a topical decongestant for a few days.' },

  // --- LOW: note ---
  { id: 'fq-cation', a: 'class:fluoroquinolone', b: 'class:polyvalent_cation', severity: 'LOW', systemicOnly: true, risk: 'Antacids/iron/calcium reduce quinolone absorption.', action: 'Give the quinolone 2 h before or 6 h after.' },
  { id: 'tetracycline-cation', a: 'class:tetracycline', b: 'class:polyvalent_cation', severity: 'LOW', systemicOnly: true, risk: 'Antacids/iron/calcium reduce tetracycline absorption.', action: 'Separate doses by 2–3 h.' },
  { id: 'betahistine-antihistamine', a: 'betahistine', b: 'class:sedating_antihistamine', severity: 'LOW', systemicOnly: true, risk: 'Antihistamines may blunt betahistine.', action: 'Note only; review if vertigo control is poor.' },
]

/** Allergy groups: what the patient wrote → which substances/classes it rules out, plus cross-reactive groups. */
export const ALLERGY_GROUPS: Array<{
  id: string
  label: string
  match: RegExp
  refs: Ref[]
  crossReactive?: { refs: Ref[]; severity: Severity; note: string }
}> = [
  {
    id: 'penicillin',
    label: 'penicillin',
    match: /penicil|amoxy?cil|ampicil|augmentin|cloxacil|flucloxacil|piperacil|clavulan|\bpcn\b/i,
    refs: ['class:penicillin'],
    crossReactive: { refs: ['class:cephalosporin'], severity: 'MEDIUM', note: 'Cross-reactivity with cephalosporins is low (~1–2%) but avoid after anaphylaxis to a penicillin.' },
  },
  {
    id: 'cephalosporin',
    label: 'cephalosporin',
    match: /cephalospor|\bcef[a-z]+|cephalexin|ceftriax/i,
    refs: ['class:cephalosporin'],
    crossReactive: { refs: ['class:penicillin'], severity: 'MEDIUM', note: 'Possible cross-reactivity with penicillins.' },
  },
  { id: 'sulfonamide', label: 'sulfonamide', match: /sulfa|sulpha|sulfonamide|co-?trimoxazole|septran|bactrim/i, refs: ['class:sulfonamide_antibiotic'] },
  {
    id: 'nsaid',
    label: 'NSAID / aspirin',
    match: /nsaid|aspirin|ibuprofen|diclofenac|aceclofenac|naproxen|nimesulide|mefenamic|ketorolac|etoricoxib|brufen|combiflam|voveran/i,
    refs: ['class:nsaid'],
  },
  { id: 'macrolide', label: 'macrolide', match: /macrolide|azithro|clarithro|erythro|roxithro/i, refs: ['class:macrolide'] },
  { id: 'quinolone', label: 'quinolone', match: /quinolone|ciproflox|levoflox|oflox|moxiflox|norflox/i, refs: ['class:fluoroquinolone'] },
  { id: 'opioid', label: 'opioid', match: /opioid|codeine|morphine|tramadol|tapentadol/i, refs: ['class:opioid'] },
  { id: 'paracetamol', label: 'paracetamol', match: /paracetamol|acetaminophen|crocin|dolo\b|calpol/i, refs: ['paracetamol'] },
  { id: 'tetracycline', label: 'tetracycline', match: /tetracycl|doxycycl|minocycl/i, refs: ['class:tetracycline'] },
  { id: 'aminoglycoside', label: 'aminoglycoside', match: /aminoglycoside|gentamic|amikac|tobramyc|neomyc|framycet|soframycin/i, refs: ['class:aminoglycoside'] },
]

/** "None", "No known drug allergies", "NKDA" … mean no allergies. */
export const NO_ALLERGY = /^\s*(none|nil|no|na|n\/a|nkda|nkfda|no known( drug)? allerg(y|ies)|not known|-)\s*\.?\s*$/i

export type PatientRule = {
  id: string
  refs: Ref[]
  severity: Severity
  kind: 'age' | 'pregnancy' | 'condition'
  /** Applies when the patient's age in years is below this. */
  ageBelow?: number
  /** Applies at or above this age. */
  ageAtLeast?: number
  /** Applies when this pattern matches the patient's conditions text (history, examination, diagnoses). */
  condition?: RegExp
  /** Only when the drug acts systemically / only when it is a local ear preparation. */
  route?: 'systemic' | 'ear'
  /** How the patient factor is named in the alert title (conditions). */
  label?: string
  risk: string
  action: string
}

export const PATIENT_RULES: PatientRule[] = [
  // Age
  { id: 'age-aspirin', kind: 'age', refs: ['aspirin'], ageBelow: 16, severity: 'HIGH', route: 'systemic', risk: 'Aspirin in children and teenagers — Reye’s syndrome.', action: 'Use paracetamol or ibuprofen.' },
  { id: 'age-nimesulide', kind: 'age', refs: ['nimesulide'], ageBelow: 12, severity: 'HIGH', route: 'systemic', risk: 'Nimesulide is prohibited in children under 12 in India (hepatotoxicity).', action: 'Use paracetamol or ibuprofen.' },
  { id: 'age-codeine-tramadol', kind: 'age', refs: ['codeine', 'tramadol'], ageBelow: 12, severity: 'HIGH', route: 'systemic', risk: 'Codeine/tramadol under 12 — life-threatening respiratory depression.', action: 'Contraindicated. Use paracetamol/ibuprofen.' },
  { id: 'age-promethazine', kind: 'age', refs: ['promethazine'], ageBelow: 2, severity: 'HIGH', route: 'systemic', risk: 'Promethazine under 2 years — fatal respiratory depression.', action: 'Contraindicated.' },
  { id: 'age-fq', kind: 'age', refs: ['class:fluoroquinolone'], ageBelow: 18, severity: 'MEDIUM', route: 'systemic', risk: 'Systemic fluoroquinolones in children — musculoskeletal adverse effects.', action: 'Use only when no alternative; ear drops are not affected.' },
  { id: 'age-tetracycline', kind: 'age', refs: ['class:tetracycline'], ageBelow: 8, severity: 'MEDIUM', route: 'systemic', risk: 'Tooth discolouration and enamel hypoplasia under 8 years.', action: 'Choose another antibiotic.' },
  { id: 'age-elderly-benzo', kind: 'age', refs: ['class:benzodiazepine'], ageAtLeast: 65, severity: 'MEDIUM', route: 'systemic', risk: 'Falls, confusion and sedation in older adults (Beers criteria).', action: 'Avoid; if needed, lowest dose for the shortest time.' },
  { id: 'age-elderly-antihistamine', kind: 'age', refs: ['class:sedating_antihistamine'], ageAtLeast: 65, severity: 'MEDIUM', route: 'systemic', risk: 'Anticholinergic effects in older adults — confusion, falls, urinary retention.', action: 'Prefer a non-sedating antihistamine (e.g. fexofenadine).' },
  { id: 'age-elderly-nsaid', kind: 'age', refs: ['class:nsaid'], ageAtLeast: 65, severity: 'LOW', route: 'systemic', risk: 'Higher GI-bleed and renal risk in older adults.', action: 'Shortest course; consider a PPI.' },

  // Pregnancy (applies when pregnancy is recorded in the report)
  { id: 'preg-raas', kind: 'pregnancy', refs: ['class:raas'], severity: 'HIGH', route: 'systemic', risk: 'Fetal renal damage and death.', action: 'Contraindicated in pregnancy.' },
  { id: 'preg-statin', kind: 'pregnancy', refs: ['simvastatin', 'atorvastatin', 'rosuvastatin', 'lovastatin', 'pravastatin'], severity: 'HIGH', route: 'systemic', risk: 'Statins are contraindicated in pregnancy.', action: 'Stop during pregnancy.' },
  { id: 'preg-teratogen', kind: 'pregnancy', refs: ['warfarin', 'acenocoumarol', 'isotretinoin', 'methotrexate', 'valproate', 'misoprostol', 'leflunomide', 'thalidomide'], severity: 'HIGH', route: 'systemic', risk: 'Known teratogen.', action: 'Contraindicated in pregnancy.' },
  { id: 'preg-tetracycline', kind: 'pregnancy', refs: ['class:tetracycline'], severity: 'HIGH', route: 'systemic', risk: 'Fetal tooth and bone effects; maternal hepatotoxicity.', action: 'Choose another antibiotic.' },
  { id: 'preg-aminoglycoside', kind: 'pregnancy', refs: ['class:aminoglycoside'], severity: 'HIGH', route: 'systemic', risk: 'Fetal ototoxicity (congenital deafness).', action: 'Avoid systemic aminoglycosides in pregnancy.' },
  { id: 'preg-fq', kind: 'pregnancy', refs: ['class:fluoroquinolone'], severity: 'MEDIUM', route: 'systemic', risk: 'Avoid systemic fluoroquinolones in pregnancy.', action: 'Prefer a penicillin/cephalosporin if not allergic.' },
  { id: 'preg-nsaid', kind: 'pregnancy', refs: ['class:nsaid'], severity: 'MEDIUM', route: 'systemic', risk: 'NSAIDs — avoid from 20 weeks (oligohydramnios, ductus closure).', action: 'Prefer paracetamol.' },
  { id: 'preg-opioid', kind: 'pregnancy', refs: ['codeine', 'tramadol'], severity: 'MEDIUM', route: 'systemic', risk: 'Neonatal withdrawal and respiratory depression near term.', action: 'Avoid, or shortest course.' },

  // Conditions (history, examination and diagnoses in this report)
  { id: 'cond-perforation-ototoxic-drops', kind: 'condition', label: 'Perforated eardrum / CSOM', refs: ['class:aminoglycoside'], route: 'ear', severity: 'HIGH', condition: /perforat|\bcsom\b|chronic suppurative otitis|grommet|ventilation tube|open (middle ear|cavity)/i, risk: 'Aminoglycoside ear drops with a non-intact tympanic membrane — permanent cochleovestibular damage.', action: 'Use non-ototoxic drops (ciprofloxacin or ofloxacin) instead.' },
  { id: 'cond-asthma-nsaid', kind: 'condition', label: 'Asthma / nasal polyps', refs: ['class:nsaid'], route: 'systemic', severity: 'MEDIUM', condition: /asthma|bronchospasm|nasal polyp/i, risk: 'NSAID/aspirin can trigger bronchospasm (aspirin-exacerbated respiratory disease).', action: 'Prefer paracetamol; avoid if previous reaction.' },
  { id: 'cond-asthma-betablocker', kind: 'condition', label: 'Asthma', refs: ['class:beta_blocker_nonselective'], route: 'systemic', severity: 'HIGH', condition: /asthma|bronchospasm/i, risk: 'Non-selective beta-blockers can cause severe bronchospasm in asthma.', action: 'Contraindicated.' },
  { id: 'cond-renal-nsaid', kind: 'condition', label: 'Kidney disease', refs: ['class:nsaid'], route: 'systemic', severity: 'MEDIUM', condition: /kidney|renal|ckd|nephr/i, risk: 'NSAIDs worsen renal function.', action: 'Avoid; use paracetamol.' },
  { id: 'cond-renal-metformin', kind: 'condition', label: 'Kidney disease', refs: ['metformin'], route: 'systemic', severity: 'MEDIUM', condition: /kidney|renal|ckd|nephr/i, risk: 'Lactic acidosis risk in renal impairment.', action: 'Check eGFR; reduce or stop below 30.' },
  { id: 'cond-renal-aminoglycoside', kind: 'condition', label: 'Kidney disease', refs: ['class:aminoglycoside'], route: 'systemic', severity: 'MEDIUM', condition: /kidney|renal|ckd|nephr/i, risk: 'Nephro- and ototoxicity accumulate in renal impairment.', action: 'Adjust dose to renal function and monitor levels.' },
  { id: 'cond-liver-paracetamol', kind: 'condition', label: 'Liver disease', refs: ['paracetamol'], route: 'systemic', severity: 'LOW', condition: /liver|hepat|cirrho/i, risk: 'Reduced paracetamol tolerance in liver disease.', action: 'Maximum 2 g a day.' },
  { id: 'cond-liver-nimesulide', kind: 'condition', label: 'Liver disease', refs: ['nimesulide', 'ketoconazole'], route: 'systemic', severity: 'HIGH', condition: /liver|hepat|cirrho/i, risk: 'Hepatotoxic drug in liver disease.', action: 'Contraindicated; choose an alternative.' },
  { id: 'cond-ulcer-nsaid', kind: 'condition', label: 'Peptic ulcer / GERD', refs: ['class:nsaid'], route: 'systemic', severity: 'MEDIUM', condition: /peptic|ulcer|gerd|gastritis|gi bleed|acid reflux/i, risk: 'NSAIDs worsen ulcer/GI-bleed risk.', action: 'Prefer paracetamol, or add a PPI.' },
  { id: 'cond-htn-decongestant', kind: 'condition', label: 'Hypertension', refs: ['class:sympathomimetic_decongestant'], route: 'systemic', severity: 'MEDIUM', condition: /hypertens|high blood pressure|\bhtn\b/i, risk: 'Oral decongestants raise blood pressure.', action: 'Prefer saline or a short course of topical decongestant.' },
  { id: 'cond-diabetes-steroid', kind: 'condition', label: 'Diabetes', refs: ['class:systemic_corticosteroid'], route: 'systemic', severity: 'MEDIUM', condition: /diabet|\bdm\b|\bt2dm\b/i, risk: 'Systemic steroids raise blood sugar.', action: 'Advise glucose monitoring; adjust diabetic treatment during the course.' },
  { id: 'cond-heart-qt', kind: 'condition', label: 'Heart disease', refs: ['domperidone'], route: 'systemic', severity: 'MEDIUM', condition: /heart|cardiac|arrhythm|long qt|heart failure/i, risk: 'Domperidone increases arrhythmia risk in cardiac disease.', action: 'Avoid in cardiac disease or long QT.' },
  { id: 'cond-epilepsy', kind: 'condition', label: 'Epilepsy', refs: ['tramadol', 'class:fluoroquinolone'], route: 'systemic', severity: 'MEDIUM', condition: /epilep|seizure|convuls/i, risk: 'Lowers the seizure threshold.', action: 'Avoid in epilepsy where possible.' },
  { id: 'cond-myasthenia', kind: 'condition', label: 'Myasthenia gravis', refs: ['class:fluoroquinolone', 'class:aminoglycoside', 'class:macrolide'], route: 'systemic', severity: 'HIGH', condition: /myasthenia/i, risk: 'Can precipitate a myasthenic crisis.', action: 'Avoid; choose another antibiotic.' },
  { id: 'cond-tonsillectomy-codeine', kind: 'condition', label: 'Under 18, tonsillectomy / sleep apnoea', refs: ['codeine', 'tramadol'], ageBelow: 18, route: 'systemic', severity: 'HIGH', condition: /tonsillectom|adenoidectom|adenotonsillectom|sleep apnoea|sleep apnea|\bosa\b/i, risk: 'Codeine/tramadol after tonsillectomy/adenoidectomy or with sleep apnoea in under-18s — fatal respiratory depression.', action: 'Contraindicated. Use paracetamol/ibuprofen.' },
]

/** Substances whose duplication is dangerous enough to block (maximum daily dose easily exceeded). */
export const HIGH_RISK_DUPLICATES = new Set(['paracetamol'])

/** Classes where two different members together are duplicate therapy. */
export const DUPLICATE_CLASSES = ['macrolide', 'fluoroquinolone', 'antihistamine', 'ppi', 'benzodiazepine', 'opioid', 'systemic_corticosteroid', 'cephalosporin', 'penicillin']
