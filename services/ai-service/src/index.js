require('../../common/tracing');
const { createApp, finalize, start, asyncHandler, HttpError, ok, requireRole, callService } = require('../../common');
const { validate, z } = require('../../common/validate');
const rules = require('./rules');
const llm = require('./llm');

const S = {
  hospital: process.env.HOSPITAL_SERVICE_URL || 'http://localhost:4002',
  patient: process.env.PATIENT_SERVICE_URL || 'http://localhost:4003',
  clinical: process.env.CLINICAL_SERVICE_URL || 'http://localhost:4004',
  ipd: process.env.IPD_SERVICE_URL || 'http://localhost:4010',
};
const DISCLAIMER = 'AI suggestion — not a diagnosis. A doctor must review it.';

const app = createApp('ai-service');

/** Try the LLM, fall back to the rules result if it is off or fails. */
async function withLLM(fallback, messages, opts) {
  if (!llm.enabled()) return { text: fallback, provider: 'rules' };
  try {
    const text = await llm.chat(messages, opts);
    return text ? { text, provider: llm.PROVIDER } : { text: fallback, provider: 'rules' };
  } catch (err) {
    console.warn(`[ai-service] ${llm.PROVIDER} failed, using rules: ${err.message}`);
    return { text: fallback, provider: 'rules', note: 'The AI model was unavailable, so a standard answer is shown.' };
  }
}

app.get('/config', requireRole(), (_req, res) => ok(res, { provider: llm.PROVIDER, llm: llm.enabled() }));

/* Symptom checker for patients -> suggests a department (never a diagnosis) */
app.post('/triage', requireRole(), validate({
  body: z.object({ message: z.string().min(2, 'Describe your symptoms').max(1500), history: z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string() })).max(10).optional() }),
}), asyncHandler(async (req, res) => {
  const departments = await callService(S.hospital, '/departments', { headers: { 'x-user-id': req.user.id, 'x-user-role': req.user.role } })
    .then((r) => r.data.map((d) => d.departmentName)).catch(() => []);
  const conversation = [...(req.body.history || []).filter((m) => m.role === 'user').map((m) => m.content), req.body.message].join('. ');
  const base = rules.triage(conversation, departments);
  // Emergencies are always answered by the rules engine — fast and predictable.
  if (base.urgency === 'emergency') return ok(res, { ...base, provider: 'rules', disclaimer: DISCLAIMER });
  const out = await withLLM(base.reply, [
    ...(req.body.history || []),
    { role: 'user', content: `${req.body.message}\n\n(Departments at this hospital: ${departments.join(', ')}. A rules check suggested "${base.suggestedDepartment}". In 2-4 short sentences, say which department fits and why, ask one helpful follow-up question, and mention when to go to emergency. No diagnosis.)` },
  ], { maxTokens: 220 });
  ok(res, { ...base, reply: out.text, provider: out.provider, note: out.note, disclaimer: DISCLAIMER });
}));

/* Drug-interaction and allergy check while prescribing */
app.post('/interactions', requireRole('doctor', 'pharmacy'), validate({
  body: z.object({ medicines: z.array(z.string()).min(1), patientId: z.string().optional(), allergies: z.string().optional() }),
}), asyncHandler(async (req, res) => {
  let { allergies } = req.body;
  if (!allergies && req.body.patientId) {
    allergies = await callService(S.patient, `/internal/patients/${req.body.patientId}`).then((r) => r.data.allergies || '').catch(() => '');
  }
  const findings = rules.checkInteractions(req.body.medicines, allergies);
  ok(res, { findings, checked: req.body.medicines.length, allergies: allergies || null, provider: 'rules', disclaimer: 'Based on a built-in list of common interactions. It is not complete — use clinical judgement.' });
}));

/* Plain-language explanation of a lab report (patients and doctors) */
app.post('/explain-report', requireRole('patient', 'doctor', 'nurse'), validate({ body: z.object({ labTestId: z.string() }) }), asyncHandler(async (req, res) => {
  const test = (await callService(S.clinical, `/internal/labtests/${req.body.labTestId}`)).data;
  if (req.user.role === 'patient' && test.patientId !== req.user.profileId) throw new HttpError(403, 'Not your report');
  if (test.status !== 'completed') throw new HttpError(400, 'This report is not ready yet');
  const base = rules.explainReport(test);
  const fallback = [base.summary, ...base.points, base.next].join('\n');
  const values = (test.report.values || []).map((v) => `${v.parameter}: ${v.value} ${v.unit || ''} (range ${v.range || '-'})${v.flag ? ` [${v.flag}]` : ''}`).join('\n');
  const out = await withLLM(fallback, [{ role: 'user', content: `Explain this ${test.testName} result to a patient in simple English, in under 120 words. Mention only values marked high/low, what they generally mean, and to discuss with their doctor.\n${values}` }], { maxTokens: 300 });
  ok(res, { ...base, text: out.text, provider: out.provider, note: out.note, disclaimer: DISCLAIMER });
}));

/* Discharge summary draft for the doctor to edit */
app.post('/discharge-draft', requireRole('doctor'), validate({ body: z.object({ admissionId: z.string() }) }), asyncHandler(async (req, res) => {
  const [adm, clinical] = await Promise.all([
    callService(S.ipd, `/internal/admissions/${req.body.admissionId}`).then((r) => r.data),
    callService(S.clinical, `/internal/admissions/${req.body.admissionId}/clinical`).then((r) => r.data).catch(() => ({})),
  ]);
  const draft = rules.draftDischarge(adm, clinical);
  if (llm.enabled()) {
    const out = await withLLM(draft.treatment, [{ role: 'user', content: `Rewrite this hospital course as a concise, professional discharge summary paragraph (max 120 words). Keep every fact, add nothing:\n${draft.treatment}\nDoctor round notes: ${(adm.rounds || []).map((r) => r.note).join(' | ')}` }], { maxTokens: 300 });
    draft.treatment = out.text;
    draft.provider = out.provider;
  } else draft.provider = 'rules';
  ok(res, { ...draft, aiDrafted: true, disclaimer: 'Draft generated from the admission record. Review and edit before approving.' });
}));

finalize(app);

if (require.main === module) {
  start(app, { name: 'ai-service', port: process.env.PORT || 4011, mongoName: 'medihome_ai' });
}

module.exports = { app };
