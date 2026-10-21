import type { Locale } from '@/lib/i18n/locales'

type Copy = {
  title: string
  confidential: string
  language: string
  fullName: string
  age: string
  gender: string
  male: string
  female: string
  other: string
  select: string
  phone: string
  email: string
  region: string
  ear: string
  nose: string
  throat: string
  dob: string
  complaints: string
  complaintsHint: string
  duration: string
  severity: string
  mild: string
  moderate: string
  severe: string
  photos: string
  photosHint: string
  consent: string
  submit: string
  submitting: string
  received: string
  patientNumber: string
  nameRequired: string
  consentRequired: string
  photoTooLarge: string
  photoType: string
  week: string
  months: string
  chronic: string
}

const COMPLAINTS: Record<string, Record<Locale, string>> = {
  ear_discharge: { en: 'Fluid coming from the ear', hi: 'कान से पानी या मवाद आना', mr: 'कानातून पाणी किंवा स्त्राव', gu: 'કાનમાંથી પાણી કે સ્ત્રાવ', te: 'చెవి నుంచి నీరు లేదా స్రావం' },
  ear_pain: { en: 'Ear pain', hi: 'कान में दर्द', mr: 'कानात दुखणे', gu: 'કાનમાં દુખાવો', te: 'చెవి నొప్పి' },
  reduced_hearing: { en: 'Hearing is less', hi: 'सुनाई कम देना', mr: 'ऐकू कमी येणे', gu: 'સાંભળવામાં ઓછું થવું', te: 'వినికిడి తగ్గడం' },
  ear_itching: { en: 'Itching in the ear', hi: 'कान में खुजली', mr: 'कानात खाज', gu: 'કાનમાં ખંજવાળ', te: 'చెవిలో దురద' },
  tinnitus: { en: 'Ringing in the ear', hi: 'कान में घंटी बजना', mr: 'कानात घंटा वाजणे', gu: 'કાનમાં ઘંટડી વાગવી', te: 'చెవిలో గంటలు మోగడం' },
  dizziness: { en: 'Dizziness or spinning', hi: 'चक्कर आना', mr: 'चक्कर येणे', gu: 'ચક્કર આવવા', te: 'తల తిరగడం' },
  swelling: { en: 'Swelling around the ear', hi: 'कान के पास सूजन', mr: 'कानाजवळ सूज', gu: 'કાન પાસે સોજો', te: 'చెవి దగ్గర వాపు' },
  nasal_discharge: { en: 'Runny nose', hi: 'नाक बहना', mr: 'नाक वाहणे', gu: 'નાક વહેવું', te: 'ముక్కు కారడం' },
  nasal_obstruction: { en: 'Blocked nose', hi: 'नाक बंद होना', mr: 'नाक बंद होणे', gu: 'નાક બંધ થવું', te: 'ముక్కు మూసుకోవడం' },
  sneezing: { en: 'Sneezing', hi: 'छींक आना', mr: 'शिंक येणे', gu: 'છીંક આવવી', te: 'తుమ్ములు' },
  epistaxis: { en: 'Nose bleed', hi: 'नाक से खून आना', mr: 'नाकातून रक्त येणे', gu: 'નાકમાંથી લોહી પડવું', te: 'ముక్కు నుంచి రక్తం' },
  headache: { en: 'Headache with nose problem', hi: 'नाक के साथ सिर दर्द', mr: 'नाकासोबत डोकेदुखी', gu: 'નાક સાથે માથાનો દુખાવો', te: 'ముక్కు సమస్యతో తలనొప్పి' },
  smell_disturbance: { en: 'Smell is reduced or changed', hi: 'सूंघने में कमी', mr: 'वास कमी जाणवणे', gu: 'સૂંઘવામાં ફેરફાર', te: 'వాసన తగ్గడం లేదా మారడం' },
  snoring: { en: 'Snoring at night', hi: 'रात में खर्राटे', mr: 'रात्री घोरणे', gu: 'રાત્રે નાકમાંથી અવાજ', te: 'రాత్రి గురక' },
  sore_throat: { en: 'Sore throat or throat pain', hi: 'गले में दर्द', mr: 'घसा दुखणे', gu: 'ગળામાં દુખાવો', te: 'గొంతు నొప్పి' },
  difficulty_swallowing: { en: 'Difficulty swallowing', hi: 'निगलने में कठिनाई', mr: 'गिळताना त्रास', gu: 'ગળવામાં તકલીફ', te: 'మింగడంలో ఇబ్బంది' },
  painful_swallowing: { en: 'Pain while swallowing', hi: 'निगलते समय दर्द', mr: 'गिळताना दुखणे', gu: 'ગળતી વખતે દુખાવો', te: 'మింగేటప్పుడు నొప్పి' },
  voice_change: { en: 'Hoarse or changed voice', hi: 'आवाज़ बैठना या बदलना', mr: 'आवाज बसणे किंवा बदलणे', gu: 'અવાજ બેસી જવો કે બદલાવો', te: 'గొంతు బొంగురుపోవడం లేదా మారడం' },
  foreign_body_sensation: { en: 'Feeling of something stuck in the throat', hi: 'गले में कुछ अटका हुआ लगना', mr: 'घशात काहीतरी अडकल्यासारखे वाटणे', gu: 'ગળામાં કંઈક ફસાયેલું લાગવું', te: 'గొంతులో ఏదో ఇరుక్కున్నట్లు అనిపించడం' },
  neck_swelling: { en: 'Swelling or lump in the neck', hi: 'गर्दन में सूजन या गांठ', mr: 'मानेला सूज किंवा गाठ', gu: 'ગરદનમાં સોજો કે ગાંઠ', te: 'మెడలో వాపు లేదా గడ్డ' },
  recurrent_throat_infections: { en: 'Repeated throat infections', hi: 'बार-बार गले में संक्रमण', mr: 'वारंवार घशाचा संसर्ग', gu: 'વારંવાર ગળાનો ચેપ', te: 'తరచూ గొంతు ఇన్ఫెక్షన్' },
}

export const PATIENT_COPY: Record<Locale, Copy> = {
  en: {
    title: 'Patient intake',
    confidential: 'Confidential intake for {clinic}',
    language: 'Language',
    fullName: 'Full name',
    age: 'Age',
    gender: 'Gender',
    male: 'Male',
    female: 'Female',
    other: 'Other',
    select: 'Select',
    phone: 'Phone',
    email: 'Email',
    region: 'Where is the problem?',
    ear: 'Ear',
    nose: 'Nose',
    throat: 'Throat',
    dob: 'Date of birth',
    complaints: 'What is bothering you?',
    complaintsHint: 'Tap all that apply. Only these questions — your doctor will ask the rest.',
    duration: 'For how long?',
    severity: 'How bad is it?',
    mild: 'Mild',
    moderate: 'Moderate',
    severe: 'Severe',
    photos: 'Add a photo (optional)',
    photosHint: 'Ear, nose, prescription, or report. Your doctor will see this.',
    consent: 'I agree that this clinic may use my details for this visit.',
    submit: 'Submit',
    submitting: 'Submitting…',
    received: 'Intake received',
    patientNumber: 'Your clinic number is',
    nameRequired: 'Please enter your name and what is bothering you.',
    consentRequired: 'Please agree to continue.',
    photoTooLarge: 'Each photo must be under 1.5 MB.',
    photoType: 'Use a photo (JPG, PNG, or WEBP).',
    week: 'Less than 1 week',
    months: '1 week to 3 months',
    chronic: 'More than 3 months',
  },
  hi: {
    title: 'मरीज़ का फॉर्म',
    confidential: '{clinic} के लिए गोपनीय फॉर्म',
    language: 'भाषा',
    fullName: 'पूरा नाम',
    age: 'उम्र',
    gender: 'लिंग',
    male: 'पुरुष',
    female: 'महिला',
    other: 'अन्य',
    select: 'चुनें',
    phone: 'फ़ोन',
    email: 'ईमेल',
    region: 'समस्या कहाँ है?',
    ear: 'कान',
    nose: 'नाक',
    throat: 'गला',
    dob: 'जन्म तिथि',
    complaints: 'क्या तकलीफ है?',
    complaintsHint: 'जो लागू हो वह चुनें। बस ये ज़रूरी सवाल — बाकी डॉक्टर पूछेंगे।',
    duration: 'कब से है?',
    severity: 'कितनी तकलीफ है?',
    mild: 'हल्की',
    moderate: 'मध्यम',
    severe: 'ज़्यादा',
    photos: 'फ़ोटो जोड़ें (ज़रूरी नहीं)',
    photosHint: 'कान, नाक, पर्ची या रिपोर्ट। डॉक्टर को दिखेगी।',
    consent: 'मैं सहमत हूँ कि क्लिनिक इस विज़िट के लिए मेरी जानकारी इस्तेमाल करे।',
    submit: 'भेजें',
    submitting: 'भेज रहे हैं…',
    received: 'फॉर्म मिल गया',
    patientNumber: 'आपका क्लिनिक नंबर है',
    nameRequired: 'नाम और तकलीफ चुनें।',
    consentRequired: 'आगे बढ़ने के लिए सहमत हों।',
    photoTooLarge: 'हर फ़ोटो 1.5 MB से छोटी हो।',
    photoType: 'JPG, PNG या WEBP फ़ोटो लगाएँ।',
    week: '1 हफ्ते से कम',
    months: '1 हफ्ते से 3 महीने',
    chronic: '3 महीने से ज़्यादा',
  },
  mr: {
    title: 'रुग्ण नोंदणी',
    confidential: '{clinic} साठी गोपनीय फॉर्म',
    language: 'भाषा',
    fullName: 'पूर्ण नाव',
    age: 'वय',
    gender: 'लिंग',
    male: 'पुरुष',
    female: 'स्त्री',
    other: 'इतर',
    select: 'निवडा',
    phone: 'फोन',
    email: 'ईमेल',
    region: 'त्रास कुठे आहे?',
    ear: 'कान',
    nose: 'नाक',
    throat: 'घसा',
    dob: 'जन्मतारीख',
    complaints: 'काय त्रास आहे?',
    complaintsHint: 'लागू असलेले निवडा. फक्त गरजेचे प्रश्न — बाकी डॉक्टर विचारतील.',
    duration: 'कधीपासून?',
    severity: 'त्रास किती आहे?',
    mild: 'हलका',
    moderate: 'मध्यम',
    severe: 'जास्त',
    photos: 'फोटो जोडा (ऐच्छिक)',
    photosHint: 'कान, नाक, पर्ची किंवा रिपोर्ट. डॉक्टर पाहू शकतील.',
    consent: 'या भेटीसाठी क्लिनिक माझी माहिती वापरू शकते यास मी सहमत आहे.',
    submit: 'पाठवा',
    submitting: 'पाठवत आहे…',
    received: 'नोंद मिळाली',
    patientNumber: 'तुमचा क्लिनिक क्रमांक',
    nameRequired: 'नाव आणि त्रास निवडा.',
    consentRequired: 'पुढे जाण्यासाठी सहमती द्या.',
    photoTooLarge: 'प्रत्येक फोटो 1.5 MB पेक्षा छोटा असावा.',
    photoType: 'JPG, PNG किंवा WEBP फोटो वापरा.',
    week: '१ आठवड्यापेक्षा कमी',
    months: '१ आठवडा ते ३ महिने',
    chronic: '३ महिन्यांपेक्षा जास्त',
  },
  gu: {
    title: 'દર્દી ફોર્મ',
    confidential: '{clinic} માટે ગોપનીય ફોર્મ',
    language: 'ભાષા',
    fullName: 'પૂરું નામ',
    age: 'ઉંમર',
    gender: 'લિંગ',
    male: 'પુરુષ',
    female: 'સ્ત્રી',
    other: 'અન્ય',
    select: 'પસંદ કરો',
    phone: 'ફોન',
    email: 'ઈમેલ',
    region: 'તકલીફ ક્યાં છે?',
    ear: 'કાન',
    nose: 'નાક',
    throat: 'ગળું',
    dob: 'જન્મ તારીખ',
    complaints: 'શું તકલીફ છે?',
    complaintsHint: 'લાગુ પડે તે પસંદ કરો. ફક્ત જરૂરી પ્રશ્નો — બાકી ડૉક્ટર પૂછશે.',
    duration: 'ક્યારથી છે?',
    severity: 'કેટલી તકલીફ છે?',
    mild: 'હળવી',
    moderate: 'મધ્યમ',
    severe: 'વધુ',
    photos: 'ફોટો ઉમેરો (વૈકલ્પિક)',
    photosHint: 'કાન, નાક, ચિઠ્ઠી અથવા રિપોર્ટ. ડૉક્ટર જોઈ શકશે.',
    consent: 'આ મુલાકાત માટે ક્લિનિક મારી માહિતી વાપરી શકે તેમ હું સહમત છું.',
    submit: 'મોકલો',
    submitting: 'મોકલી રહ્યા છીએ…',
    received: 'ફોર્મ મળ્યું',
    patientNumber: 'તમારો ક્લિનિક નંબર',
    nameRequired: 'નામ અને તકલીફ પસંદ કરો.',
    consentRequired: 'આગળ વધવા સહમત થાઓ.',
    photoTooLarge: 'દરેક ફોટો 1.5 MBથી નાનો હોવો જોઈએ.',
    photoType: 'JPG, PNG અથવા WEBP ફોટો વાપરો.',
    week: '1 અઠવાડિયાથી ઓછું',
    months: '1 અઠવાડિયુંથી 3 મહિના',
    chronic: '3 મહિનાથી વધુ',
  },
  te: {
    title: 'రోగి ఫారం',
    confidential: '{clinic} కోసం గోప్య ఫారం',
    language: 'భాష',
    fullName: 'పూర్తి పేరు',
    age: 'వయసు',
    gender: 'లింగం',
    male: 'పురుషుడు',
    female: 'స్త్రీ',
    other: 'ఇతరులు',
    select: 'ఎంచుకోండి',
    phone: 'ఫోన్',
    email: 'ఈమెయిల్',
    region: 'సమస్య ఎక్కడ ఉంది?',
    ear: 'చెవి',
    nose: 'ముక్కు',
    throat: 'గొంతు',
    dob: 'పుట్టిన తేదీ',
    complaints: 'ఏమి ఇబ్బంది?',
    complaintsHint: 'వర్తించేవి ఎంచుకోండి. అవసరమైన ప్రశ్నలు మాత్రమే — మిగిలినవి డాక్టర్ అడుగుతారు.',
    duration: 'ఎంత కాలంగా?',
    severity: 'ఎంత ఇబ్బంది?',
    mild: 'తక్కువ',
    moderate: 'మధ్యస్థం',
    severe: 'ఎక్కువ',
    photos: 'ఫోటో జోడించండి (ఐచ్ఛికం)',
    photosHint: 'చెవి, ముక్కు, రిసీటు లేదా రిపోర్టు. డాక్టర్ చూస్తారు.',
    consent: 'ఈ సందర్శన కోసం క్లినిక్ నా వివరాలు వాడవచ్చని అంగీకరిస్తున్నాను.',
    submit: 'పంపండి',
    submitting: 'పంపుతున్నాం…',
    received: 'ఫారం అందింది',
    patientNumber: 'మీ క్లినిక్ నంబర్',
    nameRequired: 'పేరు మరియు సమస్యను ఎంచుకోండి.',
    consentRequired: 'కొనసాగడానికి అంగీకరించండి.',
    photoTooLarge: 'ప్రతి ఫోటో 1.5 MB కంటే చిన్నగా ఉండాలి.',
    photoType: 'JPG, PNG లేదా WEBP ఫోటో వాడండి.',
    week: '1 వారం కంటే తక్కువ',
    months: '1 వారం నుంచి 3 నెలలు',
    chronic: '3 నెలల కంటే ఎక్కువ',
  },
}

export function complaintLabel(locale: Locale, id: string) {
  return COMPLAINTS[id]?.[locale] ?? COMPLAINTS[id]?.en ?? id
}
