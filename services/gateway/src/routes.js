/**
 * Every public URL, mapped to the microservice that owns it.
 *   [method, publicPath, service, servicePath, roles, perm?]
 *
 * roles: null = public, [] = any logged-in user, ['admin'] = only those roles.
 * perm:  optional fine-grained permission also required (see common/permissions.js).
 * Path params (":id") and a trailing "*" are copied into servicePath.
 * Services enforce their own role checks too (defence in depth), so module prefixes
 * like /api/care/* can simply require a logged-in user here.
 *
 * Section 1 is the original Medihome API Specification v1.0 — kept exactly.
 */
const PORTALS = ['admin', 'doctor', 'op', 'lab', 'pharmacy', 'patient', 'nurse', 'coordinator', 'caregiver', 'platform'];
const STAFF = ['admin', 'doctor', 'op', 'lab', 'pharmacy', 'nurse', 'coordinator'];

const routes = [
  /* ================= 1. Original spec (v1.0) ================= */
  ...PORTALS.flatMap((p) => [
    ['post', `/api/${p}`, 'auth', `/login/${p}`, null],
    ['post', `/api/${p}/logout`, 'auth', '/logout', null],
  ]),
  // Admin
  ['post', '/api/admin/addDepartment', 'hospital', '/departments', ['admin']],
  ['get', '/api/admin/department', 'hospital', '/departments', ['admin']],
  ['post', '/api/admin/addDoctor', 'hospital', '/doctors', ['admin']],
  ['get', '/api/admin/getdoctorDetails', 'hospital', '/doctors', ['admin']],
  ['patch', '/api/admin/blockDoctor/:id', 'hospital', '/doctors/:id/block', ['admin']],
  ['get', '/api/admin/getPatientDetails', 'patient', '/patients', ['admin']],
  ['delete', '/api/admin/deletePatient/:id', 'patient', '/patients/:id', ['admin'], 'patients.delete'],
  ['patch', '/api/admin/approveLeave/:id', 'hospital', '/leaves/:id/approve', ['admin']],
  ['patch', '/api/admin/DeclineLeave/:id', 'hospital', '/leaves/:id/decline', ['admin']],
  ['get', '/api/admin/BillingRecords', 'pharmacy', '/bills', ['admin']],
  // Doctor
  ['get', '/api/doctor/getAppointments', 'patient', '/appointments', ['doctor']],
  ['post', '/api/doctor/updateStatus/:id', 'patient', '/appointments/:id/status', ['doctor']],
  ['get', '/api/doctor/getPatients', 'patient', '/doctor/patients', ['doctor']],
  ['post', '/api/doctor/addPrescription', 'clinical', '/prescriptions', ['doctor']],
  ['post', '/api/doctor/addLabtest', 'clinical', '/labtests', ['doctor']],
  ['post', '/api/doctor/applyLeave', 'hospital', '/leaves', ['doctor']],
  // Receptionist (OP)
  ['post', '/api/op/addPatient', 'patient', '/patients', ['op']],
  ['patch', '/api/op/editPatient/:id', 'patient', '/patients/:id', ['op']],
  ['delete', '/api/op/DeletePatient/:id', 'patient', '/patients/:id', ['op'], 'patients.delete'],
  ['post', '/api/op/scheduleAppointments', 'patient', '/appointments', ['op']],
  ['patch', '/api/lead/cancelAppointments/:id', 'patient', '/appointments/:id/cancel', ['op']],
  ['get', '/api/op/listDoctor', 'hospital', '/doctors', ['op']],
  ['post', '/api/op/sendMessage', 'notification', '/messages', ['op', 'admin']],
  ['get', '/api/op/patientList', 'patient', '/patients', ['op']],
  ['get', '/api/op/patientDetails/:id', 'patient', '/patients/:id', ['op']],
  ['delete', '/api/op/patientDelete/:id', 'patient', '/patients/:id', ['op'], 'patients.delete'],
  ['get', '/api/op/patientRequest', 'patient', '/requests', ['op']],
  // Laboratory
  ['get', '/api/lab/labTest', 'clinical', '/labtests', ['lab']],
  ['patch', '/api/lab/updatelabTest/:id', 'clinical', '/labtests/:id', ['lab']],
  ['post', '/api/lab/AddTestReport/:id', 'clinical', '/labtests/:id/report', ['lab']],
  // Pharmacy
  ['get', '/api/pharmacy/getPrecription', 'clinical', '/prescriptions', ['pharmacy']],
  ['get', '/api/pharmacy/getMedicines', 'pharmacy', '/medicines', ['pharmacy']],
  ['post', '/api/pharmacy/addMedicines', 'pharmacy', '/medicines', ['pharmacy']],
  ['post', '/api/pharmacy/requestMedicine', 'pharmacy', '/requests', ['pharmacy']],
  ['post', '/api/pharmacy/generateBill', 'pharmacy', '/bills', ['pharmacy']],
  // Patient
  ['post', '/api/patient/addDetails', 'patient', '/patients/me/details', ['patient']],
  ['get', '/api/patient/getDoctors', 'hospital', '/doctors', ['patient']],
  ['get', '/api/patient/getDepartments', 'hospital', '/departments', ['patient']],
  ['get', '/api/patient/Myprofile', 'patient', '/patients/me/profile', ['patient']],

  /* ================= 2. Additions in v1 build ================= */
  ['post', '/api/auth/refresh', 'auth', '/refresh', null],
  ['get', '/api/auth/me', 'auth', '/me', []],
  ['post', '/api/patient/register', 'auth', '/register/patient', null],
  ['delete', '/api/admin/department/:id', 'hospital', '/departments/:id', ['admin']],
  ['get', '/api/admin/leaves', 'hospital', '/leaves', ['admin']],
  ['get', '/api/admin/medicines', 'pharmacy', '/medicines', ['admin']],
  ['get', '/api/admin/staff', 'auth', '/staff', ['admin']],
  ['post', '/api/admin/addStaff', 'auth', '/staff', ['admin'], 'staff.manage'],
  ['patch', '/api/admin/blockStaff/:id', 'auth', '/staff/:id/block', ['admin'], 'staff.manage'],
  ['get', '/api/doctor/profile', 'hospital', '/doctors/me', ['doctor']],
  ['get', '/api/doctor/patient/:id', 'patient', '/patients/:id', ['doctor']],
  ['get', '/api/doctor/patientRecords/:id', 'clinical', '/patients/:id/records', ['doctor', 'nurse']],
  ['get', '/api/doctor/prescriptions', 'clinical', '/prescriptions', ['doctor']],
  ['get', '/api/doctor/labtests', 'clinical', '/labtests', ['doctor']],
  ['get', '/api/doctor/leaves', 'hospital', '/leaves', ['doctor']],
  ['get', '/api/doctor/departments', 'hospital', '/departments', ['doctor']],
  ['get', '/api/doctor/medicines', 'pharmacy', '/medicines', ['doctor', 'nurse']],
  ['patch', '/api/op/cancelAppointments/:id', 'patient', '/appointments/:id/cancel', ['op']],
  ['get', '/api/op/appointments', 'patient', '/appointments', ['op', 'admin']],
  ['get', '/api/op/departments', 'hospital', '/departments', ['op']],
  ['get', '/api/op/messages', 'notification', '/messages', ['op', 'admin']],
  ['patch', '/api/op/rejectRequest/:id', 'patient', '/requests/:id/reject', ['op']],
  ['get', '/api/pharmacy/getPrescription', 'clinical', '/prescriptions', ['pharmacy']],
  ['patch', '/api/pharmacy/updateMedicine/:id', 'pharmacy', '/medicines/:id', ['pharmacy']],
  ['get', '/api/pharmacy/requests', 'pharmacy', '/requests', ['pharmacy']],
  ['patch', '/api/pharmacy/requests/:id', 'pharmacy', '/requests/:id', ['pharmacy']],
  ['get', '/api/pharmacy/bills', 'pharmacy', '/bills', ['pharmacy']],
  ['post', '/api/patient/requestAppointment', 'patient', '/requests', ['patient']],

  /* ================= 3. v2: platform, security, multi-hospital ================= */
  ['get', '/api/public/tenants', 'auth', '/tenants/public', null],
  ['patch', '/api/auth/me', 'auth', '/me', []],
  ['post', '/api/auth/password', 'auth', '/password', []],
  ['get', '/api/auth/tenant', 'auth', '/tenant', []],
  ['post', '/api/auth/mfa/verify', 'auth', '/mfa/verify', null],
  ['post', '/api/auth/mfa/setup', 'auth', '/mfa/setup', STAFF.concat('platform')],
  ['post', '/api/auth/mfa/enable', 'auth', '/mfa/enable', STAFF.concat('platform')],
  ['post', '/api/auth/mfa/disable', 'auth', '/mfa/disable', STAFF.concat('platform')],
  ['post', '/api/patient/otp/request', 'auth', '/otp/request', null],
  ['post', '/api/patient/otp/verify', 'auth', '/otp/verify', null],
  ['get', '/api/admin/permissions', 'auth', '/permissions', ['admin']],
  ['put', '/api/admin/permissions/:role', 'auth', '/permissions/:role', ['admin']],
  ['post', '/api/admin/permissions/:role/reset', 'auth', '/permissions/:role/reset', ['admin']],
  ['get', '/api/platform/tenants', 'auth', '/tenants', ['platform']],
  ['post', '/api/platform/tenants', 'auth', '/tenants', ['platform']],
  ['patch', '/api/platform/tenants/:id', 'auth', '/tenants/:id', ['platform']],
  ['get', '/api/admin/audit', 'audit', '/audit', ['admin'], 'audit.view'],
  ['get', '/api/admin/audit/summary', 'audit', '/audit/summary', ['admin'], 'audit.view'],

  /* ================= 4. v2: doctors, schedules, appointments ================= */
  ['get', '/api/departments', 'hospital', '/departments', []],
  ['get', '/api/doctors', 'hospital', '/doctors', []],
  ['get', '/api/doctors/:id', 'hospital', '/doctors/:id', []],
  ['patch', '/api/admin/doctor/:id', 'hospital', '/doctors/:id', ['admin']],
  ['patch', '/api/doctor/profile', 'hospital', '/doctors/me', ['doctor']],
  ['get', '/api/doctors/:id/schedule', 'hospital', '/doctors/:id/schedule', []],
  ['put', '/api/doctors/:id/schedule', 'hospital', '/doctors/:id/schedule', ['admin', 'doctor']],
  ['get', '/api/doctors/:id/slots', 'hospital', '/doctors/:id/slots', []],
  ['patch', '/api/op/checkIn/:id', 'patient', '/appointments/:id/check-in', ['op']],
  ['get', '/api/appointments/:id/video', 'patient', '/appointments/:id/video', ['doctor', 'patient']],
  ['get', '/api/patient/appointments', 'patient', '/patients/me/appointments', ['patient']],
  ['get', '/api/patients', 'patient', '/patients', ['op', 'admin', 'nurse', 'coordinator', 'doctor']],
  ['get', '/api/patients/:id', 'patient', '/patients/:id', ['op', 'admin', 'nurse', 'coordinator', 'doctor']],
  ['get', '/api/abha/mode', 'patient', '/abha/mode', []],
  ['post', '/api/patient/abha', 'patient', '/patients/me/abha', ['patient']],
  ['post', '/api/op/abha/:id', 'patient', '/patients/:id/abha', ['op', 'admin']],
  ['get', '/api/public/queue/:tenantId', 'notification', '/public/queue/:tenantId', null],

  /* ================= 5. v2: lab catalogue & reports ================= */
  ['get', '/api/lab/catalog', 'clinical', '/catalog', []],
  ['post', '/api/admin/labCatalog', 'clinical', '/catalog', ['admin']],
  ['patch', '/api/admin/labCatalog/:id', 'clinical', '/catalog/:id', ['admin']],
  ['get', '/api/labtests/:id', 'clinical', '/labtests/:id', []],
  ['get', '/api/prescriptions', 'clinical', '/prescriptions', ['doctor', 'pharmacy', 'admin', 'nurse']],

  /* ================= 6. v2: pharmacy purchasing & expiry ================= */
  ['get', '/api/pharmacy/medicines/:id/batches', 'pharmacy', '/medicines/:id/batches', ['pharmacy', 'admin']],
  ['get', '/api/pharmacy/expiring', 'pharmacy', '/batches/expiring', ['pharmacy', 'admin']],
  ['post', '/api/pharmacy/batches/:id/write-off', 'pharmacy', '/batches/:id/write-off', ['pharmacy']],
  ['get', '/api/pharmacy/suppliers', 'pharmacy', '/suppliers', ['pharmacy', 'admin']],
  ['post', '/api/pharmacy/suppliers', 'pharmacy', '/suppliers', ['pharmacy', 'admin'], 'pharmacy.purchase'],
  ['patch', '/api/pharmacy/suppliers/:id', 'pharmacy', '/suppliers/:id', ['pharmacy', 'admin'], 'pharmacy.purchase'],
  ['get', '/api/pharmacy/purchase-orders', 'pharmacy', '/purchase-orders', ['pharmacy', 'admin']],
  ['post', '/api/pharmacy/purchase-orders', 'pharmacy', '/purchase-orders', ['pharmacy', 'admin'], 'pharmacy.purchase'],
  ['patch', '/api/pharmacy/purchase-orders/:id/status', 'pharmacy', '/purchase-orders/:id/status', ['pharmacy', 'admin'], 'pharmacy.purchase'],
  ['post', '/api/pharmacy/purchase-orders/:id/receive', 'pharmacy', '/purchase-orders/:id/receive', ['pharmacy', 'admin'], 'pharmacy.purchase'],

  /* ================= 7. v2: modules (prefix routes, services enforce roles) ================= */
  ['post', '/api/billing/payments/razorpay/webhook', 'billing', '/payments/razorpay/webhook', null],
  ['all', '/api/billing/*', 'billing', '/*', []],
  ['all', '/api/care/*', 'caregiver', '/*', []],
  ['all', '/api/ipd/*', 'ipd', '/*', []],
  ['all', '/api/ai/*', 'ai', '/*', []],
  ['get', '/api/notifications', 'notification', '/notifications', []],
  ['post', '/api/notifications/*', 'notification', '/notifications/*', []],
  ['get', '/api/files/:id/content', 'document', '/files/:id/content', null],
  ['get', '/api/public/verify/:docId', 'document', '/public/verify/:docId', null],
  ['get', '/api/pdf/:kind/:id', 'document', '/pdf/:kind/:id', []],
  ['all', '/api/files', 'document', '/files', []],
  ['delete', '/api/files/:id', 'document', '/files/:id', []],
];

module.exports = { routes, PORTALS };
