const { triage, checkInteractions, explainReport, draftDischarge } = require('../../ai-service/src/rules');

const DEPTS = ['General Medicine', 'Cardiology', 'Orthopaedics', 'Paediatrics', 'Dermatology', 'Oncology'];

describe('symptom triage', () => {
  test('red flags always mean emergency, with no department', () => {
    const r = triage('Severe chest pain going to my left arm and sweating', DEPTS);
    expect(r.urgency).toBe('emergency');
    expect(r.suggestedDepartment).toBeNull();
    expect(r.reply).toMatch(/108/);
  });
  test('routes common complaints to the right department', () => {
    expect(triage('knee pain after a fall', DEPTS).suggestedDepartment).toBe('Orthopaedics');
    expect(triage('itchy rash on my arm', DEPTS).suggestedDepartment).toBe('Dermatology');
    expect(triage('my baby has a fever', DEPTS).suggestedDepartment).toBe('Paediatrics');
  });
  test('only suggests departments the hospital actually has', () => {
    expect(triage('itchy rash', ['General Medicine', 'Cardiology']).suggestedDepartment).toBe('General Medicine');
  });
  test('sudden or severe symptoms are marked "soon"', () => expect(triage('high fever since yesterday', DEPTS).urgency).toBe('soon'));
});

describe('drug interaction check', () => {
  test('flags warfarin + aspirin as major', () => {
    const f = checkInteractions(['Warfarin 5 mg', 'Aspirin 75']);
    expect(f[0]).toMatchObject({ type: 'interaction', severity: 'major' });
  });
  test('flags an allergy conflict as contraindicated and sorts it first', () => {
    const f = checkInteractions(['Amoxicillin 500', 'Paracetamol 650', 'Warfarin 5'], 'Penicillin, dust');
    expect(f[0]).toMatchObject({ type: 'allergy', severity: 'contraindicated' });
    expect(f.some((x) => x.type === 'interaction' && x.severity === 'moderate')).toBe(true);
  });
  test('returns nothing for a safe combination', () => expect(checkInteractions(['Paracetamol 650', 'Cetirizine 10'])).toEqual([]));
});

describe('report explanation and discharge draft', () => {
  test('mentions only out-of-range values', () => {
    const r = explainReport({ testName: 'Lipid Profile', report: { values: [{ parameter: 'LDL', value: '160', unit: 'mg/dL', range: '< 100', flag: 'high' }, { parameter: 'HDL', value: '50', unit: 'mg/dL', range: '> 40' }] } });
    expect(r.summary).toMatch(/1 value outside/);
    expect(r.points.join(' ')).toMatch(/LDL/);
    expect(r.points.join(' ')).not.toMatch(/HDL/);
  });
  test('discharge draft is built from the admission record', () => {
    const d = draftDischarge({ admittedAt: '2026-12-01', reason: 'Pneumonia', diagnosis: 'Right lower lobe pneumonia', rounds: [{ note: 'Improving on IV antibiotics' }], nursing: [] }, { prescriptions: [{ medicines: [{ name: 'Amoxiclav 625', dosage: '1 tab', frequency: '1-0-1', days: 5 }] }], labTests: [] });
    expect(d.finalDiagnosis).toBe('Right lower lobe pneumonia');
    expect(d.treatment).toMatch(/Improving on IV antibiotics/);
    expect(d.medications).toMatch(/Amoxiclav 625/);
  });
});
