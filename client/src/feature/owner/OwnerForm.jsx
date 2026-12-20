import { SearchableSelect } from '../../components/ui/SearchableSelect';
import { useEffect, useRef, useState } from 'react';
import { loadOwnerLists, ownerError, saveOwner } from './owner.api.js';

export const readable = (value) => typeof value === 'string'
  ? value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
  : value;

function displayValue(field, value) {
  if (field.type === 'checkbox') return Boolean(value);
  if (field.type === 'multiple') return value ?? [];
  if (value == null) return '';
  if (field.type === 'date') return String(value).slice(0, 10);
  if (field.type === 'time') return String(value).includes('T') ? String(value).slice(11, 16) : String(value).slice(0, 5);
  if (field.type === 'datetime-local') {
    const instant = new Date(value);
    instant.setMinutes(instant.getMinutes() - instant.getTimezoneOffset());
    return instant.toISOString().slice(0, 16);
  }
  return String(value);
}

function payload(fields, values, editing) {
  return Object.fromEntries(fields.flatMap((field) => {
    const value = typeof values[field.name] === 'string' ? values[field.name].trim() : values[field.name];
    if (value === '' || value == null) return editing && field.nullable ? [[field.name, null]] : [];
    if (field.type === 'number' && field.step !== '0.01') return [[field.name, Number(value)]];
    if (field.type === 'datetime-local') return [[field.name, new Date(value).toISOString()]];
    return [[field.name, value]];
  }));
}

function initialValues(fields, defaults) {
  return Object.fromEntries(fields.map((field) => [field.name, displayValue(field, defaults[field.name] ?? field.initial)]));
}

function recordLabel(row) {
  return row.full_name || row.name || row.enrollment_code || row.invoice_number || row.learner_licence_reference ||
    row.application_reference || row.due_on?.slice(0, 10) || row.email || '#' + row.id;
}

function choicesFor(field, data, values) {
  const records = data[field.resource] || [];
  if (field.resource && field.type !== 'multiple') {
    return records.filter((row) =>
      (!field.filter || field.filter(row, data, values)) &&
      (!field.role || row.is_active && data.Memberships?.some((membership) =>
        membership.user_id === row.id && data.Roles?.some((role) => role.id === membership.role_id && role.code === field.role))))
      .map((row) => [row.id, recordLabel(row)]);
  }
  return (field.choices || []).map((value) => [value, records.find((row) => row.code === value)?.name || readable(value)]);
}

function OwnerField({ field, value, onChange, data, values }) {
  const options = choicesFor(field, data, values);
  const caption = field.label + (field.optional || field.type === 'checkbox' ? '' : ' *');
  if (field.type === 'multiple') return (
    <fieldset>
      <legend>{caption}</legend>
      {options.map(([key, label]) => <label key={key} className="flex gap-2">
        <input type="checkbox" checked={value.includes(key)} onChange={(event) =>
          onChange(event.target.checked ? [...value, key] : value.filter((item) => item !== key))} />
        {label}
      </label>)}
    </fieldset>
  );
  const props = { value, onChange: (event) => onChange(event.target.value), required: !field.optional };
  return <label>
    {caption}
    {field.type === 'checkbox' ? (
      <input type="checkbox" checked={value} onChange={(event) => onChange(event.target.checked)} />
    ) : field.type === 'file' ? (
      <input type="file" required accept="application/pdf,image/png,image/jpeg" onChange={(event) => onChange(event.target.files[0])} />
    ) : field.resource && data.school ? (
      <SearchableSelect ariaLabel={field.label} required={!field.optional} value={value} onChange={onChange}
        options={[{value:'', label:field.optional ? 'None' : 'Select'}, ...options.map(([id, label]) => ({
          value:id, label:label + ' / #' + id,
        }))]} />
    ) : field.choices || field.resource ? (
      <select {...props}>
        <option value="">{field.optional ? '—' : 'Select'}</option>
        {options.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>
    ) : field.type === 'textarea' ? <textarea {...props} /> : (
      <input {...props} type={field.type || 'text'} min={field.min} max={field.max} step={field.step} />
    )}
  </label>;
}

export function OwnerForm({ action, defaults = {}, data, close, onSaved }) {
  const nextLine = useRef(0);
  const makeLine = (group) => ({ key: ++nextLine.current, values: initialValues(group.fields, {}) });
  const [values, setValues] = useState(() => initialValues(action.fields, defaults));
  const [lines, setLines] = useState(() => Object.fromEntries((action.groups || []).map((group) =>
    [group.name, Array.from({ length: group.minimum }, () => makeLine(group))])));
  const [lookups, setLookups] = useState({});
  const [lookupError, setLookupError] = useState('');
  const [retry, setRetry] = useState(0);
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState('');
  const attempt = useRef(null);
  const [resources] = useState(() => {
    const required = action.fields.flatMap((field) => field.role ? [field.resource, 'Roles', 'Memberships'] : field.resource || []);
    if (action.title === 'New licence record') required.push('Courses');
    return [...new Set(required)].filter((resource) => !data[resource]);
  });

  useEffect(() => {
    if (!resources.length) return;
    const controller = new AbortController();
    loadOwnerLists(resources, controller.signal).then((result) => {
      if (!controller.signal.aborted) setLookups(result);
    }).catch((failure) => {
      if (!controller.signal.aborted) setLookupError(ownerError(failure));
    });
    return () => controller.abort();
  }, [resources, retry]);

  const loading = resources.some((resource) => !lookups[resource]);
  const options = { ...data, ...lookups };

  async function submit(event) {
    event.preventDefault();
    if (attempt.current?.pending || loading) return;
    if (action.fields.some((field) => field.type === 'multiple' && !values[field.name]?.length)) {
      setError('Select at least one role.');
      return;
    }
    const request = payload(action.fields, values, action.method === 'patch');
    for (const field of action.fields) {
      if (field.resource && field.type !== 'multiple' && request[field.name] &&
          !choicesFor(field, options, values).some(([key]) => key === request[field.name])) {
        setError(`Choose a valid ${field.label.toLowerCase()}.`);
        return;
      }
    }
    for (const group of action.groups || []) {
      request[group.name] = lines[group.name].map((line) => payload(group.fields, line.values));
    }
    const { file } = request;
    const signature = JSON.stringify(request);
    const sameAttempt = attempt.current?.signature === signature && attempt.current.file === file;
    const key = sameAttempt ? attempt.current.key : crypto.randomUUID();
    attempt.current = { signature, file, key, pending: true };
    setError('');
    setPosting(true);
    try {
      onSaved(await saveOwner(action, request, key));
    } catch (failure) {
      setError(ownerError(failure));
    } finally {
      attempt.current.pending = false;
      setPosting(false);
    }
  }

  return <form onSubmit={submit} aria-busy={posting || loading}>
    {!action.fields.length && <p>Confirm to continue.</p>}
    {lookupError ? <p role="alert">{lookupError} <button type="button" onClick={() => {
      setLookupError('');
      setRetry((version) => version + 1);
    }}>Retry</button></p> : loading && <p role="status">Loading choices…</p>}
    <div className="form">
      {action.fields.map((field) => <OwnerField key={field.name} field={field} data={options} values={values}
        value={values[field.name]} onChange={(value) => setValues((current) => ({ ...current, [field.name]: value }))} />)}
    </div>
    {(action.groups || []).map((group) => <section key={group.name}>
      {lines[group.name].map((line, index) => <fieldset key={line.key}>
        <legend>{group.label} {index + 1}</legend>
        <div className="form">
          {group.fields.map((field) => <OwnerField key={field.name} field={field} data={options} values={line.values}
            value={line.values[field.name]} onChange={(value) => setLines((current) => ({
              ...current, [group.name]: current[group.name].map((item) => item.key === line.key
                ? { ...item, values: { ...item.values, [field.name]: value } } : item),
            }))} />)}
        </div>
        {lines[group.name].length > group.minimum && <button type="button" onClick={() => setLines((current) => ({
          ...current, [group.name]: current[group.name].filter((item) => item.key !== line.key),
        }))}>Remove {group.label.toLowerCase()}</button>}
      </fieldset>)}
      {lines[group.name].length < group.maximum && <button type="button" onClick={() => setLines((current) => ({
        ...current, [group.name]: [...current[group.name], makeLine(group)],
      }))}>Add {group.label.toLowerCase()}</button>}
    </section>)}
    {error && <p role="alert">{error}</p>}
    <footer>
      <button type="button" onClick={close} disabled={posting}>Cancel</button>
      <button type="submit" className="primary" disabled={posting || loading}>{posting ? 'Saving…' : 'Confirm'}</button>
    </footer>
  </form>;
}
