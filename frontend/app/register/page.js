'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Logo from '@/components/Logo';
import { Field, Spinner } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useForm } from '@/lib/hooks';
import { api } from '@/lib/api';

export default function RegisterPage() {
  const { register } = useAuth();
  const router = useRouter();
  const { values, set, errors, setErrors } = useForm({ tenantId: 'main', firstName: '', lastName: '', email: '', phoneNumber: '', gender: '', dob: '', password: '' });
  const [tenants, setTenants] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { api('/public/tenants').then(setTenants).catch(() => {}); }, []);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await register(values);
      router.replace('/patient');
    } catch (err) {
      setError(err.message);
      if (err.details) setErrors(err.details);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="register-lines min-h-screen px-5 py-8 sm:px-10">
      <Link href="/"><Logo /></Link>
      <div className="mx-auto max-w-[560px] py-12">
        <div className="mb-2 h-2 w-16 rounded-full bg-band-patient" aria-hidden />
        <h1 className="text-[34px] font-semibold">Create your patient account</h1>
        <p className="mt-1 text-muted">Book visits, pay bills online and see your prescriptions, reports and home-care updates in one place.</p>

        <form onSubmit={submit} className="panel mt-8 grid gap-4 p-6 sm:grid-cols-2">
          {tenants.length > 1 && (
            <Field as="select" label="Hospital" name="tenantId" value={values.tenantId} onChange={set('tenantId')} className="sm:col-span-2">
              {tenants.map((t) => <option key={t._id} value={t._id}>{t.name}{t.city ? `, ${t.city}` : ''}</option>)}
            </Field>
          )}
          <Field label="First name" name="firstName" value={values.firstName} onChange={set('firstName')} error={errors.firstName} required autoComplete="given-name" />
          <Field label="Last name" name="lastName" value={values.lastName} onChange={set('lastName')} autoComplete="family-name" />
          <Field label="Email" name="email" type="email" value={values.email} onChange={set('email')} error={errors.email} required autoComplete="email" className="sm:col-span-2" />
          <Field label="Phone number" name="phoneNumber" type="tel" value={values.phoneNumber} onChange={set('phoneNumber')} autoComplete="tel" />
          <Field label="Date of birth" name="dob" type="date" value={values.dob} onChange={set('dob')} />
          <Field as="select" label="Gender" name="gender" value={values.gender} onChange={set('gender')}>
            <option value="">Prefer not to say</option>
            <option value="female">Female</option>
            <option value="male">Male</option>
            <option value="other">Other</option>
          </Field>
          <Field label="Password" name="password" type="password" value={values.password} onChange={set('password')} error={errors.password} required minLength={6} hint="At least 6 characters" autoComplete="new-password" />
          {error && <p className="rounded-[10px] bg-alert-tint px-3.5 py-2.5 text-[14px] text-alert sm:col-span-2" role="alert">{error}</p>}
          <button className="btn w-full bg-band-patient py-3 text-white sm:col-span-2" disabled={busy}>
            {busy ? <Spinner className="size-4 text-white" /> : 'Create account'}
          </button>
        </form>
        <p className="mt-6 text-center text-[14px] text-muted">
          Already registered? <Link href="/login?role=patient" className="font-semibold text-ink underline underline-offset-4">Log in</Link>
        </p>
      </div>
    </div>
  );
}
