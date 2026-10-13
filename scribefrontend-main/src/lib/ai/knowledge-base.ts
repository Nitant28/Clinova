/**
 * MediKiosk Approved ENT Clinical Knowledge Base
 *
 * Provides grounded, evidence-backed clinical reference items for
 * Otolaryngology (ENT) documentation, medical terminology, and diagnostic criteria.
 * Used to ground Gemini AI extraction without hallucination.
 */

export type KnowledgeItem = {
  source_id: string
  title: string
  version: string
  section: string
  keywords: string[]
  content: string
}

export const MEDIKIOSK_KB_ENT: KnowledgeItem[] = [
  {
    source_id: 'KB-ENT-001',
    title: 'Otitis Media & Otalgia Protocol',
    version: 'v2.1',
    section: 'Ear Disorders',
    keywords: ['ear pain', 'earache', 'otalgia', 'tympanic membrane', 'otitis media', 'ear discharge', 'hearing loss'],
    content: 'Acute Otitis Media (AOM) presents with otalgia, middle ear effusion, and erythema or bulging of the tympanic membrane. First-line antibiotic therapy when indicated is Amoxicillin (80-90 mg/kg/day). Red flags: mastoid tenderness, facial nerve weakness, vertigo.',
  },
  {
    source_id: 'KB-ENT-002',
    title: 'Acute & Chronic Rhinosinusitis',
    version: 'v1.4',
    section: 'Nose & Sinus',
    keywords: ['sinusitis', 'nasal congestion', 'rhinorrhea', 'facial pressure', 'loss of smell', 'post-nasal drip'],
    content: 'Acute Rhinosinusitis is characterized by purulent nasal discharge, nasal obstruction, and facial pain/pressure lasting <12 weeks. Viral etiology is predominant (<10 days). Bacterial etiology suspected if symptoms persist >10 days without improvement.',
  },
  {
    source_id: 'KB-ENT-003',
    title: 'Pharyngotonsillitis & Sore Throat Guidelines',
    version: 'v1.8',
    section: 'Throat & Pharynx',
    keywords: ['sore throat', 'tonsillitis', 'pharyngitis', 'dysphagia', 'fever', 'tonsillar exudate', 'cervical adenopathy'],
    content: 'Acute Pharyngitis requires evaluation using Centor Criteria (fever >38C, absence of cough, tender anterior cervical adenopathy, tonsillar exudates). Rapid Strep Test or Throat Culture recommended for score >=3 before antibiotic administration.',
  },
  {
    source_id: 'KB-ENT-004',
    title: 'Sensorineural & Conductive Hearing Loss Assessment',
    version: 'v2.0',
    section: 'Audiology',
    keywords: ['hearing loss', 'deafness', 'tinnitus', 'audiogram', 'weber test', 'rinne test', 'cerumen impaction'],
    content: 'Conductive hearing loss results from external or middle ear dysfunction (e.g. cerumen impaction, otitis media, tympanic perforation). Sensorineural hearing loss involves inner ear / cochlear or vestibulocochlear nerve pathology (e.g. presbycusis, noise-induced, sudden SNHL). Sudden SNHL requires urgent ENT evaluation and high-dose corticosteroid consideration.',
  },
  {
    source_id: 'KB-ENT-005',
    title: 'Vertigo & Vestibular Disorders',
    version: 'v1.2',
    section: 'Otoneurology',
    keywords: ['vertigo', 'dizziness', 'spinning', 'nystagmus', 'bppv', 'meniere', 'vestibular neuritis'],
    content: 'Benign Paroxysmal Positional Vertigo (BPPV) presents with brief (<1 minute) episodes of vertigo triggered by head position changes, diagnosed via Dix-Hallpike maneuver and treated with Epley repositioning. Meniere disease presents with episodic vertigo, low-frequency sensorineural hearing loss, tinnitus, and aural fullness.',
  },
]

/**
 * Retrieves relevant knowledge base items based on keywords matched in transcript or chief complaint.
 */
export function retrieveKnowledgeContext(transcriptOrText: string): KnowledgeItem[] {
  const text = transcriptOrText.toLowerCase()
  const matched: KnowledgeItem[] = []

  for (const item of MEDIKIOSK_KB_ENT) {
    const hits = item.keywords.filter((kw) => text.includes(kw.toLowerCase()))
    if (hits.length > 0) {
      matched.push(item)
    }
  }

  // Fallback: Return top 2 general KB guidelines if no keyword matched
  if (matched.length === 0) {
    return MEDIKIOSK_KB_ENT.slice(0, 2)
  }

  return matched
}
