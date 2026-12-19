import { useState } from 'react';
import { apiClient } from '../api/axios.js';

const staff = [
  ['fleet_manager', 'Mechanic'],
  ['accountant', 'Accountant'],
  ['instructor', 'Instructor'],
  ['receptionist', 'Receptionist'],
];

export function SchoolAccounts({ role }) {
  const [status, setStatus] = useState({ kind: 'idle', message: '' });
  const owner = role === 'Owner';
  if (!owner && role !== 'Learner') return null;

  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const profile = {
      full_name: values.get('full_name').trim(),
      email: values.get('email').trim(),
    };
    const phone = values.get('phone').trim();
    if (phone) profile.phone = phone;
    setStatus({ kind: 'saving', message: '' });
    try {
      await apiClient.post(owner ? '/users' : '/me/parent-access', owner
        ? { ...profile, roles: [values.get('role')] }
        : { ...profile, can_view_fees: values.has('can_view_fees') },
      { headers: { 'Idempotency-Key': window.crypto.randomUUID() } });
      form.reset();
      setStatus({ kind: 'done', message: 'Account added. They can use Other to sign in with Google.' });
    } catch (error) {
      setStatus({ kind: 'error', message: error.response?.data?.message || 'Could not add the account.' });
    }
  }

  return (
    <form className="my-4 grid gap-3" onSubmit={submit} aria-busy={status.kind === 'saving'}>
      <h3>{owner ? 'Add staff account' : 'Add parent access'}</h3>
      <label className="grid gap-1">Full name<input name="full_name" required maxLength={150} /></label>
      <label className="grid gap-1">Google email<input name="email" type="email" required maxLength={254} /></label>
      <label className="grid gap-1">Phone (optional)<input name="phone" type="tel" maxLength={25} /></label>
      {owner ? (
        <label className="grid gap-1">
          Staff role
          <select name="role" required defaultValue="">
            <option value="" disabled>Select role</option>
            {staff.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
          </select>
        </label>
      ) : (
        <label className="inline-flex items-center gap-2">
          <input type="checkbox" name="can_view_fees" /> Allow access to fees
        </label>
      )}
      <button type="submit" disabled={status.kind === 'saving'}>
        {status.kind === 'saving' ? 'Adding…' : owner ? 'Add staff' : 'Add parent'}
      </button>
      {status.message && <p role={status.kind === 'error' ? 'alert' : 'status'}>{status.message}</p>}
    </form>
  );
}
