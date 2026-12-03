'use client';

import { Field } from './ui';

export const EMPTY_PATIENT = { firstName: '', lastName: '', gender: '', dob: '', phoneNumber: '', email: '', bloodGroup: '', weight: '', address: '', allergies: '', emergencyContact: '', password: '' };
const BLOOD = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

export default function PatientForm({ form, id, onSubmit, withLogin = false, patientSide = false }) {
  const { values, set, errors } = form;
  return (
    <form id={id} onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2">
      <Field label="First name" name="firstName" value={values.firstName} onChange={set('firstName')} error={errors.firstName} required />
      <Field label="Last name" name="lastName" value={values.lastName} onChange={set('lastName')} />
      <Field as="select" label="Gender" name="gender" value={values.gender || ''} onChange={set('gender')}>
        <option value="">Not specified</option><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option>
      </Field>
      <Field label="Date of birth" type="date" name="dob" value={values.dob || ''} onChange={set('dob')} />
      <Field label="Phone number" type="tel" name="phoneNumber" value={values.phoneNumber || ''} onChange={set('phoneNumber')} required={!patientSide} />
      {!patientSide && <Field label="Email" type="email" name="email" value={values.email || ''} onChange={set('email')} hint={withLogin ? 'Needed if you want to give them a login' : undefined} />}
      <Field as="select" label="Blood group" name="bloodGroup" value={values.bloodGroup || ''} onChange={set('bloodGroup')}>
        <option value="">Unknown</option>{BLOOD.map((b) => <option key={b}>{b}</option>)}
      </Field>
      <Field label="Weight" name="weight" value={values.weight || ''} onChange={set('weight')} placeholder="72 kg" />
      <Field label="Address" name="address" value={values.address || ''} onChange={set('address')} className="sm:col-span-2" />
      <Field label="Allergies" name="allergies" value={values.allergies || ''} onChange={set('allergies')} placeholder="Penicillin, peanuts" hint="Shown in red to doctors" />
      <Field label="Emergency contact" name="emergencyContact" value={values.emergencyContact || ''} onChange={set('emergencyContact')} placeholder="Name and phone" />
      {withLogin && (
        <Field label="Patient portal password (optional)" name="password" value={values.password || ''} onChange={set('password')} minLength={6} className="sm:col-span-2" hint="Set one to let the patient log in with their email and see their reports" />
      )}
    </form>
  );
}
