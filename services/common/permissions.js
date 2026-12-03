/**
 * Fine-grained permissions on top of roles.
 * Each role gets a default set; the hospital admin can add or remove permissions per role
 * (stored in auth-service, put into the access token as `perms`).
 */
const ALL_PERMISSIONS = {
  'patients.delete': 'Delete patient records',
  'billing.discount': 'Give discounts on invoices',
  'billing.void': 'Void (cancel) invoices',
  'billing.refund': 'Record refunds',
  'pharmacy.discount': 'Give discounts on pharmacy bills',
  'pharmacy.purchase': 'Create and receive purchase orders',
  'claims.manage': 'Create and update insurance claims',
  'ipd.admit': 'Admit patients to a bed',
  'ipd.discharge': 'Discharge patients',
  'staff.manage': 'Create and block staff accounts',
  'audit.view': 'View the audit log',
  'care.manage': 'Manage caregivers, packages and assignments',
  'reports.view': 'View revenue and analytics dashboards',
};

const ROLE_DEFAULTS = {
  admin: Object.keys(ALL_PERMISSIONS),
  doctor: ['ipd.admit', 'ipd.discharge'],
  op: ['billing.discount', 'claims.manage', 'ipd.admit'],
  lab: [],
  pharmacy: ['pharmacy.discount', 'pharmacy.purchase'],
  nurse: [],
  coordinator: ['care.manage'],
  caregiver: [],
  patient: [],
  platform: [],
};

/** All roles in the system, with display names. */
const ROLES = {
  platform: 'Platform owner',
  admin: 'Hospital admin',
  doctor: 'Doctor',
  op: 'Receptionist',
  lab: 'Lab technician',
  pharmacy: 'Pharmacist',
  nurse: 'Nurse',
  coordinator: 'Care coordinator',
  caregiver: 'Caregiver',
  patient: 'Patient',
};

const hasPerm = (user, perm) => Boolean(user && (user.perms || []).includes(perm));

module.exports = { ALL_PERMISSIONS, ROLE_DEFAULTS, ROLES, hasPerm };
