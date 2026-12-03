import {
  LayoutDashboard, Building2, Stethoscope, Users, CalendarOff, Receipt, Pill, UserCog, CalendarClock, ClipboardPlus,
  FlaskConical, Inbox, MessageSquareText, PackageSearch, UserRound, CalendarPlus, IdCard, BedDouble, ShieldCheck, ScrollText,
  FileCheck2, Wallet, HeartHandshake, Truck, AlarmClock, Bot, FolderOpen, Hospital, ListChecks, AlertTriangle, Package,
  CalendarRange, Activity, Monitor,
} from 'lucide-react';

/**
 * Every portal: label, wristband colour, login field and sidebar navigation.
 * `perm` hides a link unless the user's token carries that permission.
 */
export const ROLES = {
  admin: {
    label: 'Administration', person: 'Admin', color: '#4B3F8F', loginField: 'username',
    blurb: 'Departments, doctors, billing, wards and access',
    nav: [
      { href: '/admin', label: 'Overview', icon: LayoutDashboard },
      { href: '/admin/departments', label: 'Departments', icon: Building2 },
      { href: '/admin/doctors', label: 'Doctors & timings', icon: Stethoscope },
      { href: '/admin/patients', label: 'Patients', icon: Users },
      { href: '/admin/leaves', label: 'Leave requests', icon: CalendarOff },
      { href: '/admin/invoices', label: 'Invoices & payments', icon: Wallet },
      { href: '/admin/claims', label: 'Insurance claims', icon: FileCheck2 },
      { href: '/admin/billing', label: 'Pharmacy bills', icon: Receipt },
      { href: '/admin/wards', label: 'Wards & beds', icon: BedDouble },
      { href: '/admin/lab-catalog', label: 'Lab tests & prices', icon: FlaskConical },
      { href: '/admin/medicines', label: 'Medicines', icon: Pill },
      { href: '/admin/staff', label: 'Staff accounts', icon: UserCog, perm: 'staff.manage' },
      { href: '/admin/permissions', label: 'Roles & permissions', icon: ShieldCheck },
      { href: '/admin/audit', label: 'Audit log', icon: ScrollText, perm: 'audit.view' },
    ],
  },
  doctor: {
    label: 'Doctor', person: 'Doctor', color: '#1E7A6B', loginField: 'email',
    blurb: 'Queue, video consults, inpatients and prescriptions',
    nav: [
      { href: '/doctor', label: 'Today’s queue', icon: CalendarClock },
      { href: '/doctor/inpatients', label: 'Inpatients', icon: BedDouble },
      { href: '/doctor/patients', label: 'My patients', icon: Users },
      { href: '/doctor/prescriptions', label: 'Prescriptions', icon: ClipboardPlus },
      { href: '/doctor/labtests', label: 'Lab orders', icon: FlaskConical },
      { href: '/doctor/schedule', label: 'My OP timings', icon: CalendarRange },
      { href: '/doctor/leave', label: 'Leave', icon: CalendarOff },
    ],
  },
  op: {
    label: 'Reception', person: 'Receptionist', color: '#2563A8', loginField: 'email',
    blurb: 'Registration, appointments, billing counter and admissions',
    nav: [
      { href: '/op', label: 'Appointments', icon: CalendarClock },
      { href: '/op/patients', label: 'Patients', icon: Users },
      { href: '/op/billing', label: 'Billing counter', icon: Wallet },
      { href: '/op/admissions', label: 'Admissions & beds', icon: BedDouble },
      { href: '/op/requests', label: 'Online requests', icon: Inbox },
      { href: '/op/claims', label: 'Insurance claims', icon: FileCheck2, perm: 'claims.manage' },
      { href: '/op/doctors', label: 'Doctors', icon: Stethoscope },
      { href: '/op/messages', label: 'Messages', icon: MessageSquareText },
    ],
  },
  lab: {
    label: 'Laboratory', person: 'Lab technician', color: '#B7791F', loginField: 'email',
    blurb: 'Test worklist and signed reports',
    nav: [{ href: '/lab', label: 'Test worklist', icon: FlaskConical }],
  },
  pharmacy: {
    label: 'Pharmacy', person: 'Pharmacist', color: '#A23E62', loginField: 'email',
    blurb: 'Dispense, stock, batches and purchasing',
    nav: [
      { href: '/pharmacy', label: 'Prescriptions', icon: ClipboardPlus },
      { href: '/pharmacy/medicines', label: 'Inventory', icon: Pill },
      { href: '/pharmacy/expiry', label: 'Expiry', icon: AlarmClock },
      { href: '/pharmacy/purchase-orders', label: 'Purchase orders', icon: Truck, perm: 'pharmacy.purchase' },
      { href: '/pharmacy/suppliers', label: 'Suppliers', icon: Package },
      { href: '/pharmacy/requests', label: 'Stock requests', icon: PackageSearch },
      { href: '/pharmacy/bills', label: 'Bills', icon: Receipt },
    ],
  },
  nurse: {
    label: 'Nursing', person: 'Nurse', color: '#0E7490', loginField: 'email',
    blurb: 'Ward round, vitals and bed status',
    nav: [
      { href: '/nurse', label: 'Ward & beds', icon: BedDouble },
      { href: '/nurse/patients', label: 'Inpatients', icon: Activity },
    ],
  },
  coordinator: {
    label: 'Home care', person: 'Care coordinator', color: '#B45309', loginField: 'email',
    blurb: 'Caregivers, home visits and live attendance',
    nav: [
      { href: '/coordinator', label: 'Live board', icon: Monitor },
      { href: '/coordinator/assignments', label: 'Assignments', icon: HeartHandshake },
      { href: '/coordinator/caregivers', label: 'Caregivers', icon: Users },
      { href: '/coordinator/shifts', label: 'Shifts', icon: ListChecks },
      { href: '/coordinator/incidents', label: 'Incidents', icon: AlertTriangle },
      { href: '/coordinator/packages', label: 'Care packages', icon: Package },
      { href: '/coordinator/invoices', label: 'Care invoices', icon: Wallet },
    ],
  },
  caregiver: {
    label: 'Caregiver', person: 'Caregiver', color: '#C2410C', loginField: 'email',
    blurb: 'Check in with selfie and GPS, log care',
    nav: [
      { href: '/caregiver', label: 'My shifts', icon: CalendarClock },
      { href: '/caregiver/profile', label: 'My face & profile', icon: IdCard },
    ],
  },
  patient: {
    label: 'Patient', person: 'Patient', color: '#5F7F1E', loginField: 'email',
    blurb: 'Book visits, pay bills, see reports and home care',
    nav: [
      { href: '/patient', label: 'My health', icon: UserRound },
      { href: '/patient/book', label: 'Book a visit', icon: CalendarPlus },
      { href: '/patient/bills', label: 'Bills & payments', icon: Wallet },
      { href: '/patient/care', label: 'Home care', icon: HeartHandshake },
      { href: '/patient/files', label: 'My files', icon: FolderOpen },
      { href: '/patient/assistant', label: 'Health assistant', icon: Bot },
      { href: '/patient/details', label: 'My details', icon: IdCard },
    ],
  },
  platform: {
    label: 'Platform', person: 'Platform owner', color: '#334155', loginField: 'username', hidden: true,
    blurb: 'Hospitals using this installation',
    nav: [{ href: '/platform', label: 'Hospitals', icon: Hospital }],
  },
};

export const LOGIN_ROLES = Object.keys(ROLES).filter((r) => !ROLES[r].hidden);
export const STAFF_ROLES = ['admin', 'doctor', 'op', 'lab', 'pharmacy', 'nurse', 'coordinator', 'platform'];

export const DEMO_LOGINS = {
  admin: ['admin', 'admin123'],
  doctor: ['ram@medihome.in', 'password'],
  op: ['reception@medihome.in', 'password'],
  lab: ['lab@medihome.in', 'password'],
  pharmacy: ['pharmacy@medihome.in', 'password'],
  nurse: ['nurse@medihome.in', 'password'],
  coordinator: ['coordinator@medihome.in', 'password'],
  caregiver: ['bindu@medihome.in', 'password'],
  patient: ['kiran@medihome.in', 'password'],
  platform: ['platform', 'platform123'],
};

export const homeFor = (role) => `/${role}`;
export const can = (user, perm) => Boolean(user?.perms?.includes(perm));
