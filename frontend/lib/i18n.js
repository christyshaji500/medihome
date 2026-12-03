'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

/**
 * Lightweight translations for the patient-facing screens, navigation and common actions.
 * English, Malayalam and Hindi. Missing keys fall back to English, then to the key itself.
 * Staff screens stay in English (the working language in most Indian hospitals).
 */
export const LANGUAGES = { en: 'English', ml: 'മലയാളം', hi: 'हिन्दी' };

const DICT = {
  en: {
    'nav.My health': 'My health', 'nav.Book a visit': 'Book a visit', 'nav.Bills & payments': 'Bills & payments', 'nav.Home care': 'Home care',
    'nav.My files': 'My files', 'nav.Health assistant': 'Health assistant', 'nav.My details': 'My details', 'nav.Log out': 'Log out',
    'common.notifications': 'Notifications', 'common.markAllRead': 'Mark all as read', 'common.noNotifications': 'You are all caught up.',
    'common.language': 'Language', 'common.security': 'Security', 'common.download': 'Download', 'common.view': 'View', 'common.pay': 'Pay',
    'common.save': 'Save', 'common.cancel': 'Cancel', 'common.close': 'Close',
    'landing.title': 'From the OP counter to the pharmacy window.',
    'landing.body': 'Medihome runs registration, consultations, lab work, billing, inpatient care and home caregivers for your hospital. Every team works in its own space, and every patient’s visit moves between them without paper slips.',
    'landing.open': 'Open your workspace', 'landing.book': 'Book as a patient',
    'login.title': 'Log in', 'login.subtitle': 'Pick your workspace, then enter your details.', 'login.password': 'Password', 'login.email': 'Email',
    'login.username': 'Username', 'login.useCode': 'Email me a sign-in code instead', 'login.usePassword': 'Use my password instead',
    'login.sendCode': 'Send code', 'login.enterCode': 'Enter the 6-digit code', 'login.verify': 'Verify and log in', 'login.newHere': 'New here?', 'login.createAccount': 'Create a patient account',
    'patient.greeting': 'Your visits, prescriptions, bills and reports at Medihome.',
    'patient.nextVisit': 'Next visit', 'patient.yourToken': 'Your token', 'patient.prescriptions': 'Prescriptions', 'patient.labReports': 'Lab reports',
    'patient.visitHistory': 'Visit history', 'patient.nothingBooked': 'Nothing booked', 'patient.requestVisit': 'Request a visit and reception will confirm a time.',
    'patient.mhNumber': 'Medihome number', 'patient.joinVideo': 'Join video consultation', 'patient.explain': 'Explain in simple words',
    'patient.outstanding': 'Amount due', 'patient.payNow': 'Pay now', 'patient.allPaid': 'No bills are due. Thank you!',
    'book.title': 'Book a visit', 'book.subtitle': 'Choose a doctor and a time. Reception confirms it and sends your token number.',
    'book.department': 'Department', 'book.doctor': 'Doctor', 'book.date': 'Date', 'book.time': 'Time', 'book.reason': 'What’s it about?',
    'book.inPerson': 'At the hospital', 'book.video': 'Video consultation', 'book.send': 'Send request',
    'care.title': 'Home care', 'care.arrived': 'has arrived', 'care.notYet': 'Not checked in yet', 'care.vitals': 'Vitals this week', 'care.rate': 'Rate your caregiver',
    'assistant.title': 'Health assistant', 'assistant.placeholder': 'Describe how you feel, e.g. “fever and cough since 2 days”',
    'assistant.disclaimer': 'This assistant suggests which department to visit. It does not diagnose. In an emergency call 108.',
  },
  ml: {
    'nav.My health': 'എന്റെ ആരോഗ്യം', 'nav.Book a visit': 'സന്ദർശനം ബുക്ക് ചെയ്യുക', 'nav.Bills & payments': 'ബില്ലുകളും പേയ്മെന്റുകളും', 'nav.Home care': 'ഹോം കെയർ',
    'nav.My files': 'എന്റെ ഫയലുകൾ', 'nav.Health assistant': 'ആരോഗ്യ സഹായി', 'nav.My details': 'എന്റെ വിവരങ്ങൾ', 'nav.Log out': 'ലോഗ് ഔട്ട്',
    'common.notifications': 'അറിയിപ്പുകൾ', 'common.markAllRead': 'എല്ലാം വായിച്ചതായി അടയാളപ്പെടുത്തുക', 'common.noNotifications': 'പുതിയ അറിയിപ്പുകളൊന്നുമില്ല.',
    'common.language': 'ഭാഷ', 'common.security': 'സുരക്ഷ', 'common.download': 'ഡൗൺലോഡ്', 'common.view': 'കാണുക', 'common.pay': 'പണമടയ്ക്കുക',
    'common.save': 'സേവ് ചെയ്യുക', 'common.cancel': 'റദ്ദാക്കുക', 'common.close': 'അടയ്ക്കുക',
    'landing.title': 'ഒപി കൗണ്ടർ മുതൽ ഫാർമസി വിൻഡോ വരെ.',
    'landing.body': 'രജിസ്ട്രേഷൻ, കൺസൾട്ടേഷൻ, ലാബ്, ബില്ലിംഗ്, കിടത്തിച്ചികിത്സ, ഹോം കെയർ — എല്ലാം ഒരിടത്ത്. പേപ്പർ സ്ലിപ്പുകളില്ലാതെ രോഗിയുടെ സന്ദർശനം ഓരോ വിഭാഗത്തിലൂടെയും നീങ്ങുന്നു.',
    'landing.open': 'നിങ്ങളുടെ വർക്ക്സ്പേസ് തുറക്കുക', 'landing.book': 'രോഗിയായി ബുക്ക് ചെയ്യുക',
    'login.title': 'ലോഗിൻ', 'login.subtitle': 'നിങ്ങളുടെ വിഭാഗം തിരഞ്ഞെടുത്ത് വിവരങ്ങൾ നൽകുക.', 'login.password': 'പാസ്‌വേഡ്', 'login.email': 'ഇമെയിൽ',
    'login.username': 'യൂസർനെയിം', 'login.useCode': 'പകരം ഇമെയിലിൽ ലോഗിൻ കോഡ് അയയ്ക്കുക', 'login.usePassword': 'പാസ്‌വേഡ് ഉപയോഗിക്കുക',
    'login.sendCode': 'കോഡ് അയയ്ക്കുക', 'login.enterCode': '6 അക്ക കോഡ് നൽകുക', 'login.verify': 'സ്ഥിരീകരിച്ച് ലോഗിൻ ചെയ്യുക', 'login.newHere': 'പുതിയ ആളാണോ?', 'login.createAccount': 'രോഗി അക്കൗണ്ട് തുടങ്ങുക',
    'patient.greeting': 'നിങ്ങളുടെ സന്ദർശനങ്ങൾ, കുറിപ്പടികൾ, ബില്ലുകൾ, റിപ്പോർട്ടുകൾ.',
    'patient.nextVisit': 'അടുത്ത സന്ദർശനം', 'patient.yourToken': 'നിങ്ങളുടെ ടോക്കൺ', 'patient.prescriptions': 'കുറിപ്പടികൾ', 'patient.labReports': 'ലാബ് റിപ്പോർട്ടുകൾ',
    'patient.visitHistory': 'മുൻ സന്ദർശനങ്ങൾ', 'patient.nothingBooked': 'ബുക്കിംഗ് ഒന്നുമില്ല', 'patient.requestVisit': 'സന്ദർശനം അഭ്യർത്ഥിക്കുക, റിസപ്ഷൻ സമയം ഉറപ്പിക്കും.',
    'patient.mhNumber': 'മെഡിഹോം നമ്പർ', 'patient.joinVideo': 'വീഡിയോ കൺസൾട്ടേഷനിൽ ചേരുക', 'patient.explain': 'ലളിതമായി വിശദീകരിക്കുക',
    'patient.outstanding': 'അടയ്ക്കാനുള്ള തുക', 'patient.payNow': 'ഇപ്പോൾ അടയ്ക്കുക', 'patient.allPaid': 'അടയ്ക്കാനുള്ള ബില്ലുകളൊന്നുമില്ല. നന്ദി!',
    'book.title': 'സന്ദർശനം ബുക്ക് ചെയ്യുക', 'book.subtitle': 'ഡോക്ടറെയും സമയവും തിരഞ്ഞെടുക്കുക. റിസപ്ഷൻ സ്ഥിരീകരിച്ച് ടോക്കൺ നമ്പർ അയയ്ക്കും.',
    'book.department': 'വിഭാഗം', 'book.doctor': 'ഡോക്ടർ', 'book.date': 'തീയതി', 'book.time': 'സമയം', 'book.reason': 'എന്താണ് പ്രശ്നം?',
    'book.inPerson': 'ആശുപത്രിയിൽ', 'book.video': 'വീഡിയോ കൺസൾട്ടേഷൻ', 'book.send': 'അഭ്യർത്ഥന അയയ്ക്കുക',
    'care.title': 'ഹോം കെയർ', 'care.arrived': 'എത്തിച്ചേർന്നു', 'care.notYet': 'ഇതുവരെ ചെക്ക്-ഇൻ ചെയ്തിട്ടില്ല', 'care.vitals': 'ഈ ആഴ്ചയിലെ വൈറ്റൽസ്', 'care.rate': 'കെയർഗിവറെ റേറ്റ് ചെയ്യുക',
    'assistant.title': 'ആരോഗ്യ സഹായി', 'assistant.placeholder': 'നിങ്ങൾക്ക് എന്ത് തോന്നുന്നു എന്ന് എഴുതുക, ഉദാ: “2 ദിവസമായി പനിയും ചുമയും”',
    'assistant.disclaimer': 'ഏത് വിഭാഗത്തിൽ കാണിക്കണമെന്ന് മാത്രമാണ് ഈ സഹായി നിർദേശിക്കുന്നത്. രോഗനിർണയം നടത്തുന്നില്ല. അടിയന്തര ഘട്ടത്തിൽ 108 വിളിക്കുക.',
  },
  hi: {
    'nav.My health': 'मेरा स्वास्थ्य', 'nav.Book a visit': 'विज़िट बुक करें', 'nav.Bills & payments': 'बिल और भुगतान', 'nav.Home care': 'होम केयर',
    'nav.My files': 'मेरी फ़ाइलें', 'nav.Health assistant': 'स्वास्थ्य सहायक', 'nav.My details': 'मेरी जानकारी', 'nav.Log out': 'लॉग आउट',
    'common.notifications': 'सूचनाएँ', 'common.markAllRead': 'सभी को पढ़ा हुआ करें', 'common.noNotifications': 'कोई नई सूचना नहीं।',
    'common.language': 'भाषा', 'common.security': 'सुरक्षा', 'common.download': 'डाउनलोड', 'common.view': 'देखें', 'common.pay': 'भुगतान करें',
    'common.save': 'सहेजें', 'common.cancel': 'रद्द करें', 'common.close': 'बंद करें',
    'landing.title': 'ओपीडी काउंटर से फ़ार्मेसी खिड़की तक।',
    'landing.body': 'पंजीकरण, परामर्श, लैब, बिलिंग, भर्ती मरीज़ और होम केयर — सब एक जगह। हर मरीज़ की विज़िट बिना पर्चियों के हर विभाग से गुज़रती है।',
    'landing.open': 'अपना वर्कस्पेस खोलें', 'landing.book': 'मरीज़ के रूप में बुक करें',
    'login.title': 'लॉग इन', 'login.subtitle': 'अपना विभाग चुनें, फिर अपनी जानकारी दर्ज करें।', 'login.password': 'पासवर्ड', 'login.email': 'ईमेल',
    'login.username': 'यूज़रनेम', 'login.useCode': 'इसके बजाय ईमेल पर साइन-इन कोड भेजें', 'login.usePassword': 'पासवर्ड का उपयोग करें',
    'login.sendCode': 'कोड भेजें', 'login.enterCode': '6 अंकों का कोड दर्ज करें', 'login.verify': 'सत्यापित करें और लॉग इन करें', 'login.newHere': 'नए हैं?', 'login.createAccount': 'मरीज़ खाता बनाएँ',
    'patient.greeting': 'आपकी विज़िट, पर्चे, बिल और रिपोर्ट।',
    'patient.nextVisit': 'अगली विज़िट', 'patient.yourToken': 'आपका टोकन', 'patient.prescriptions': 'पर्चे', 'patient.labReports': 'लैब रिपोर्ट',
    'patient.visitHistory': 'पिछली विज़िट', 'patient.nothingBooked': 'कोई बुकिंग नहीं', 'patient.requestVisit': 'विज़िट का अनुरोध करें, रिसेप्शन समय तय करेगा।',
    'patient.mhNumber': 'मेडिहोम नंबर', 'patient.joinVideo': 'वीडियो परामर्श से जुड़ें', 'patient.explain': 'आसान शब्दों में समझाएँ',
    'patient.outstanding': 'बकाया राशि', 'patient.payNow': 'अभी भुगतान करें', 'patient.allPaid': 'कोई बकाया बिल नहीं। धन्यवाद!',
    'book.title': 'विज़िट बुक करें', 'book.subtitle': 'डॉक्टर और समय चुनें। रिसेप्शन पुष्टि करके टोकन नंबर भेजेगा।',
    'book.department': 'विभाग', 'book.doctor': 'डॉक्टर', 'book.date': 'तारीख़', 'book.time': 'समय', 'book.reason': 'समस्या क्या है?',
    'book.inPerson': 'अस्पताल में', 'book.video': 'वीडियो परामर्श', 'book.send': 'अनुरोध भेजें',
    'care.title': 'होम केयर', 'care.arrived': 'पहुँच गए हैं', 'care.notYet': 'अभी चेक-इन नहीं किया', 'care.vitals': 'इस सप्ताह के वाइटल्स', 'care.rate': 'केयरगिवर को रेट करें',
    'assistant.title': 'स्वास्थ्य सहायक', 'assistant.placeholder': 'बताइए आप कैसा महसूस कर रहे हैं, जैसे “2 दिन से बुखार और खाँसी”',
    'assistant.disclaimer': 'यह सहायक केवल बताता है कि किस विभाग में जाएँ। यह निदान नहीं करता। आपात स्थिति में 108 पर कॉल करें।',
  },
};

const I18nContext = createContext({ lang: 'en', setLang: () => {}, t: (k, f) => f || k });

export function I18nProvider({ children }) {
  const [lang, setLangState] = useState('en');
  useEffect(() => {
    try { const saved = localStorage.getItem('mh_lang'); if (saved && DICT[saved]) setLangState(saved); } catch { /* storage unavailable */ }
  }, []);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  const setLang = useCallback((l) => {
    setLangState(l);
    try { localStorage.setItem('mh_lang', l); } catch { /* ignore */ }
  }, []);
  const t = useCallback((key, fallback) => DICT[lang]?.[key] ?? DICT.en[key] ?? fallback ?? key, [lang]);
  const value = useMemo(() => ({ lang, setLang, t }), [lang, setLang, t]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export const useI18n = () => useContext(I18nContext);
