/**
 * Deterministic "rules" engine — the default AI provider. Free, offline, predictable and unit-tested.
 * Large language models (Ollama / OpenAI-compatible / Anthropic) can be switched on via AI_PROVIDER
 * and are then used to phrase answers more naturally; these rules still run as a safety net.
 *
 * Everything here is decision SUPPORT. The UI always labels output as a suggestion for a clinician to confirm.
 */

/* ---------- Symptom triage -> department ---------- */
const RED_FLAGS = [
  { words: ['chest pain', 'chest tightness', 'pressure in chest'], with: ['breath', 'sweat', 'arm', 'jaw'], reason: 'Chest pain with breathlessness, sweating or arm/jaw pain can be a heart attack.' },
  { words: ['unconscious', 'fainted', 'not responding', 'seizure', 'fits'], reason: 'Loss of consciousness or a seizure needs immediate care.' },
  { words: ['face drooping', 'slurred speech', 'weakness on one side', 'one side weak', 'stroke'], reason: 'Sudden face drooping, weakness on one side or slurred speech may be a stroke.' },
  { words: ['severe bleeding', 'bleeding heavily', 'vomiting blood', 'blood in vomit'], reason: 'Heavy bleeding needs emergency care.' },
  { words: ["can't breathe", 'cannot breathe', 'difficulty breathing', 'severe breathless'], reason: 'Severe breathing difficulty needs emergency care.' },
  { words: ['suicid', 'kill myself', 'end my life'], reason: 'Please talk to someone now. In India you can call Tele-MANAS at 14416 (free, 24×7).' },
];

const DEPARTMENT_RULES = [
  { dept: 'Cardiology', words: ['chest pain', 'palpitation', 'heart', 'bp high', 'blood pressure', 'hypertension', 'breathless on walking', 'swelling in legs'] },
  { dept: 'Paediatrics', words: ['my child', 'my baby', 'my son', 'my daughter', 'infant', 'toddler', 'kid', 'vaccination'] },
  { dept: 'Orthopaedics', words: ['bone', 'fracture', 'joint', 'knee', 'back pain', 'neck pain', 'shoulder', 'sprain', 'ankle', 'hip pain'] },
  { dept: 'Dermatology', words: ['skin', 'rash', 'itch', 'acne', 'pimple', 'hair fall', 'eczema', 'allergy on skin', 'fungal'] },
  { dept: 'Oncology', words: ['lump', 'cancer', 'tumour', 'tumor', 'chemo', 'unexplained weight loss', 'biopsy'] },
  { dept: 'General Medicine', words: ['fever', 'cold', 'cough', 'headache', 'vomit', 'diarrhoea', 'diarrhea', 'stomach', 'tired', 'weakness', 'sugar', 'diabetes', 'body pain', 'throat'] },
];

function triage(message, departments = []) {
  const text = ` ${String(message || '').toLowerCase()} `;
  for (const f of RED_FLAGS) {
    const hit = f.words.some((w) => text.includes(w)) && (!f.with || f.with.some((w) => text.includes(w)));
    if (hit) {
      return { urgency: 'emergency', suggestedDepartment: null, reason: f.reason, reply: `${f.reason} Please go to the nearest emergency department or call 108 now. Don't wait for an appointment.` };
    }
  }
  const scores = DEPARTMENT_RULES.map((r) => ({ dept: r.dept, score: r.words.filter((w) => text.includes(w)).length })).filter((s) => s.score > 0).sort((a, b) => b.score - a.score);
  const available = departments.length ? departments : DEPARTMENT_RULES.map((r) => r.dept);
  const best = scores.find((s) => available.includes(s.dept));
  if (!best) {
    return {
      urgency: 'routine', suggestedDepartment: available.includes('General Medicine') ? 'General Medicine' : available[0] || null,
      reply: "I couldn't match your symptoms to a specialty. A General Medicine doctor is the best first step — they will refer you if needed. Could you tell me more: what you feel, since when, and anything that makes it better or worse?",
    };
  }
  const urgent = /(since (yesterday|today)|sudden|severe|very bad|high fever|worse)/.test(text);
  return {
    urgency: urgent ? 'soon' : 'routine',
    suggestedDepartment: best.dept,
    reply: `From what you describe, ${best.dept} looks like the right department.${urgent ? ' Since it sounds sudden or severe, try to be seen today.' : ''} You can book a visit below. If symptoms get much worse, go to emergency.`,
  };
}

/* ---------- Drug interactions (generic names) ---------- */
const INTERACTIONS = [
  { a: 'warfarin', b: 'aspirin', severity: 'major', effect: 'Higher risk of serious bleeding.' },
  { a: 'warfarin', b: 'ibuprofen', severity: 'major', effect: 'NSAIDs with warfarin raise bleeding risk and can cause stomach bleeds.' },
  { a: 'warfarin', b: 'paracetamol', severity: 'moderate', effect: 'Regular high-dose paracetamol can raise INR. Monitor INR.' },
  { a: 'warfarin', b: 'clarithromycin', severity: 'major', effect: 'Clarithromycin increases warfarin levels — bleeding risk.' },
  { a: 'warfarin', b: 'ciprofloxacin', severity: 'major', effect: 'Ciprofloxacin can raise INR sharply.' },
  { a: 'aspirin', b: 'ibuprofen', severity: 'moderate', effect: 'Ibuprofen can block aspirin\'s heart protection and adds GI bleeding risk.' },
  { a: 'atorvastatin', b: 'clarithromycin', severity: 'major', effect: 'Raised statin levels — risk of muscle damage (rhabdomyolysis).' },
  { a: 'simvastatin', b: 'clarithromycin', severity: 'contraindicated', effect: 'Do not combine: high risk of muscle damage.' },
  { a: 'metformin', b: 'contrast', severity: 'major', effect: 'Hold metformin around iodinated contrast — risk of lactic acidosis.' },
  { a: 'sildenafil', b: 'nitroglycerin', severity: 'contraindicated', effect: 'Dangerous drop in blood pressure.' },
  { a: 'sildenafil', b: 'isosorbide', severity: 'contraindicated', effect: 'Dangerous drop in blood pressure.' },
  { a: 'tramadol', b: 'sertraline', severity: 'major', effect: 'Risk of serotonin syndrome and seizures.' },
  { a: 'tramadol', b: 'fluoxetine', severity: 'major', effect: 'Risk of serotonin syndrome and seizures.' },
  { a: 'enalapril', b: 'spironolactone', severity: 'major', effect: 'Risk of high potassium. Check potassium levels.' },
  { a: 'ramipril', b: 'spironolactone', severity: 'major', effect: 'Risk of high potassium. Check potassium levels.' },
  { a: 'ciprofloxacin', b: 'antacid', severity: 'moderate', effect: 'Antacids reduce ciprofloxacin absorption — give 2 h apart.' },
  { a: 'levothyroxine', b: 'calcium', severity: 'moderate', effect: 'Calcium reduces levothyroxine absorption — give 4 h apart.' },
  { a: 'clopidogrel', b: 'omeprazole', severity: 'moderate', effect: 'Omeprazole may reduce clopidogrel effect; prefer pantoprazole.' },
  { a: 'amoxicillin', b: 'methotrexate', severity: 'major', effect: 'Penicillins can raise methotrexate toxicity.' },
  { a: 'digoxin', b: 'amiodarone', severity: 'major', effect: 'Amiodarone raises digoxin levels — halve the digoxin dose and monitor.' },
];

const ALLERGY_GROUPS = {
  penicillin: ['penicillin', 'amoxicillin', 'ampicillin', 'cloxacillin', 'piperacillin'],
  sulfa: ['sulfamethoxazole', 'cotrimoxazole', 'sulfasalazine'],
  nsaid: ['ibuprofen', 'diclofenac', 'naproxen', 'aspirin', 'ketorolac'],
  cephalosporin: ['cefixime', 'ceftriaxone', 'cefuroxime', 'cephalexin'],
};

const norm = (s) => String(s || '').toLowerCase();

/**
 * @param {string[]} medicines  names as typed ("Warfarin 5", "Aspirin 75")
 * @param {string}   allergies  free text from the patient record ("Penicillin, peanuts")
 */
function checkInteractions(medicines, allergies = '') {
  const meds = medicines.map(norm).filter(Boolean);
  const has = (generic) => meds.find((m) => m.includes(generic));
  const findings = [];
  for (const rule of INTERACTIONS) {
    const x = has(rule.a);
    const y = has(rule.b);
    if (x && y && x !== y) findings.push({ type: 'interaction', severity: rule.severity, drugs: [x, y], message: rule.effect });
  }
  const allergyText = norm(allergies);
  for (const [group, members] of Object.entries(ALLERGY_GROUPS)) {
    const allergic = allergyText.includes(group) || members.some((m) => allergyText.includes(m));
    if (!allergic) continue;
    members.forEach((m) => {
      const med = has(m);
      if (med) findings.push({ type: 'allergy', severity: 'contraindicated', drugs: [med], message: `Patient record lists a ${group} allergy — ${med} belongs to this group.` });
    });
  }
  // duplicate therapy (same generic twice)
  const seen = {};
  meds.forEach((m) => { const g = m.split(' ')[0]; seen[g] = (seen[g] || 0) + 1; });
  Object.entries(seen).filter(([, n]) => n > 1).forEach(([g]) => findings.push({ type: 'duplicate', severity: 'moderate', drugs: [g], message: `${g} appears more than once.` }));
  const order = { contraindicated: 0, major: 1, moderate: 2, minor: 3 };
  return findings.sort((p, q) => order[p.severity] - order[q.severity]);
}

/* ---------- Plain-language lab explanation ---------- */
const PARAM_HINTS = {
  haemoglobin: { low: 'Low haemoglobin can mean anaemia — you may feel tired or breathless.', high: 'High haemoglobin can happen with dehydration or smoking.' },
  'total wbc': { low: 'Low white cells can lower your resistance to infection.', high: 'High white cells usually mean your body is fighting an infection or inflammation.' },
  platelets: { low: 'Low platelets can make you bruise or bleed more easily.', high: 'High platelets can follow infection, inflammation or iron deficiency.' },
  ldl: { high: '"Bad" cholesterol is high. Diet, exercise and sometimes medicine bring it down.' },
  hdl: { low: '"Good" cholesterol is low. Regular exercise helps raise it.' },
  'total cholesterol': { high: 'Total cholesterol is high, which raises heart risk over time.' },
  triglycerides: { high: 'Triglycerides (a blood fat) are high — often linked to sugar, refined carbs and alcohol.' },
  'glucose (fasting)': { high: 'Fasting sugar is above normal. This may point to prediabetes or diabetes.', low: 'Sugar is low — eat something and tell your doctor if you feel shaky.' },
  hba1c: { high: 'HbA1c shows your average sugar over ~3 months is above the normal range.' },
  creatinine: { high: 'Creatinine is high, which can mean the kidneys are not filtering as well as they should.' },
  urea: { high: 'Urea is high — can be due to dehydration or kidney function.' },
  tsh: { high: 'High TSH often means an underactive thyroid.', low: 'Low TSH often means an overactive thyroid.' },
  'sgpt (alt)': { high: 'This liver enzyme is raised — can be due to fatty liver, medicines, alcohol or infection.' },
  'sgot (ast)': { high: 'This liver enzyme is raised.' },
  'total bilirubin': { high: 'Bilirubin is raised, which can cause yellowing of the eyes or skin.' },
};

function explainReport(test) {
  const values = test?.report?.values || [];
  const flagged = values.filter((v) => v.flag);
  const lines = flagged.map((v) => {
    const hint = PARAM_HINTS[norm(v.parameter)]?.[v.flag];
    return `• ${v.parameter}: ${v.value} ${v.unit || ''} is ${v.flag} (normal ${v.range || 'range not given'}). ${hint || ''}`.trim();
  });
  const summary = flagged.length
    ? `Your ${test.testName} has ${flagged.length} value${flagged.length > 1 ? 's' : ''} outside the normal range:`
    : `All the values in your ${test.testName} are within the normal range.`;
  return {
    summary,
    points: lines,
    next: flagged.length ? 'These results need to be read with your symptoms and history. Please discuss them with your doctor — don\'t change any medicines on your own.' : 'Keep this report for your records and share it with your doctor at your next visit.',
  };
}

/* ---------- Discharge summary draft ---------- */
function draftDischarge(adm, clinical = {}) {
  const meds = (clinical.prescriptions || []).flatMap((p) => p.medicines || []);
  const lastMeds = [...new Map(meds.map((m) => [m.name, m])).values()];
  const tests = (clinical.labTests || []).filter((t) => t.status === 'completed');
  const abnormal = tests.flatMap((t) => (t.report?.values || []).filter((v) => v.flag).map((v) => `${t.testName}: ${v.parameter} ${v.value} ${v.unit || ''} (${v.flag})`));
  const lastVitals = [...(adm.nursing || [])].reverse().find((n) => n.vitals && Object.values(n.vitals).some((x) => x));
  const rounds = (adm.rounds || []).map((r) => r.note).filter(Boolean);
  return {
    finalDiagnosis: adm.diagnosis || adm.reason,
    treatment: [
      `Admitted on ${new Date(adm.admittedAt).toLocaleDateString('en-IN')} with ${adm.reason}.`,
      rounds.length ? `Course in hospital: ${rounds.slice(-3).join(' ')}` : '',
      tests.length ? `Investigations done: ${tests.map((t) => t.testName).join(', ')}.` : '',
      abnormal.length ? `Significant findings: ${abnormal.join('; ')}.` : '',
      lastVitals ? `Vitals at last check: BP ${lastVitals.vitals.bpSystolic ?? '-'}/${lastVitals.vitals.bpDiastolic ?? '-'}, pulse ${lastVitals.vitals.pulse ?? '-'}, SpO2 ${lastVitals.vitals.spo2 ?? '-'}%.` : '',
    ].filter(Boolean).join(' '),
    medications: lastMeds.length ? lastMeds.map((m) => `${m.name} ${m.dosage || ''} ${m.frequency || ''} × ${m.days || '-'} days ${m.instructions ? `(${m.instructions})` : ''}`.replace(/\s+/g, ' ').trim()).join('\n') : '',
    advice: 'Take medicines as prescribed. Return to the hospital or call immediately if you have fever, increasing pain, breathlessness, bleeding or any new symptom.',
    followUp: `Review in ${adm.department || 'the same department'} OP after 7 days with this summary and reports.`,
  };
}

module.exports = { triage, checkInteractions, explainReport, draftDischarge, INTERACTIONS };
