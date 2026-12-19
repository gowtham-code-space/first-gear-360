import { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Icon } from '@iconify/react';
import car from '@iconify-icons/lucide/car';
import bell from '@iconify-icons/lucide/bell';
import menu from '@iconify-icons/lucide/menu';
import search from '@iconify-icons/lucide/search';
import { Breadcrumbs } from '../../components/ui/Breadcrumbs.jsx';
import { Modal } from '../../Editor.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import { useDebounce } from '../../hooks/useDebounce.js';
import { groups, roles, titles } from '../../model.js';
import { ownerCreate, ownerPaymentAction, ownerPreview, ownerRowActions } from './owner.actions.js';
import { listOwner, ownerError, readOwner } from './owner.api.js';
import { OwnerForm } from './OwnerForm.jsx';
import {
  OwnerDashboard, OwnerDetail, OwnerNotificationPreferences, OwnerReports, OwnerTable, ownerDependencies,
} from './OwnerViews.jsx';

const label = (module) => titles[module] || (module === 'Enrollments' ? 'Enrolments' : module);
const allowed = roles.Owner;

function OwnerSearch({ go }) {
  const [query, setQuery] = useState('');
  const [state, setState] = useState(null);
  const term = query.trim();
  const debounced = useDebounce(term, 300);
  useEffect(() => {
    if (term.length < 2 || term !== debounced) return;
    const controller = new AbortController();
    readOwner('/owner/search', controller.signal, { q: term }).then((items) => {
      if (!controller.signal.aborted) setState({ term, items });
    }).catch((error) => {
      if (!controller.signal.aborted) setState({ term, error: ownerError(error) });
    });
    return () => controller.abort();
  }, [term, debounced]);
  const current = state?.term === term ? state : null;
  return <div className="search" onKeyDown={(event) => { if (event.key === 'Escape') setQuery(''); }}>
    <Icon icon={search} />
    <input value={query} type="search" maxLength={100} aria-label="Global search" placeholder="Search records…"
      onChange={(event) => {
        setQuery(event.target.value);
        if (event.target.value.trim() !== term) setState(null);
      }} />
    {term.length >= 2 && <article aria-label="Search results">
      {!current && <p role="status">Searching…</p>}
      {current?.error && <p role="alert">{current.error}</p>}
      {current?.items?.length === 0 && <p role="status">No matching records</p>}
      {current?.items?.map((item) => <button key={item.module + item.id} onClick={() => {
        setQuery('');
        go(item.module, item.id);
      }}>{label(item.module)} · {item.label}</button>)}
    </article>}
  </div>;
}

function pageRequests(module, table, signal) {
  if (module === 'Dashboard') return {
    overview: readOwner('/dashboard/overview', signal), Learners: listOwner('Learners', signal),
    Vehicles: listOwner('Vehicles', signal), Invoices: listOwner('Invoices', signal),
  };
  const dependencies = ownerDependencies[table] || [];
  return Object.fromEntries([table, ...dependencies, ...(module === 'Notifications' ? ['Preferences'] : [])]
    .map((key) => [key, listOwner(key, signal)]));
}

export default function OwnerPortal() {
  const { roleSlug, module: rawModule } = useParams();
  const module = allowed.find((name) => name.toLowerCase() === rawModule?.toLowerCase()) || 'Dashboard';
  const auth = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const recordId = params.get('record');
  const [report, setReport] = useState('Enrollments');
  const table = module === 'Reports' ? report : module;
  const [base, setBase] = useState(null);
  const [loaded, setLoaded] = useState(null);
  const [revision, setRevision] = useState(0);
  const [modal, setModal] = useState(null);
  const [notice, setNotice] = useState(null);
  const [mobile, setMobile] = useState(false);
  const sidebar = useRef(null);
  const menuButton = useRef(null);
  const current = loaded?.key === `${module}/${table}` ? loaded : null;

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    Promise.allSettled([listOwner('Settings', signal), listOwner('Notifications', signal)]).then(([settings, notifications]) => {
      if (!signal.aborted) setBase({
        school: settings.value?.[0], unread: notifications.value?.filter((row) => !row.read_at).length,
        error: settings.status === 'rejected' || notifications.status === 'rejected',
      });
    });
    return () => controller.abort();
  }, [revision]);

  useEffect(() => {
    const controller = new AbortController();
    const entries = Object.entries(pageRequests(module, table, controller.signal));
    Promise.allSettled(entries.map(([, request]) => request)).then((results) => {
      if (controller.signal.aborted) return;
      const data = Object.fromEntries(entries.map(([key], index) => [key, results[index].value]));
      const errors = results.filter((result) => result.status === 'rejected').map((result) => ownerError(result.reason));
      setLoaded({ key: `${module}/${table}`, revision, data, errors: [...new Set(errors)] });
    });
    return () => controller.abort();
  }, [module, table, revision]);

  useEffect(() => {
    if (!recordId || current?.revision !== revision || !current.data[table]) return;
    const row = current.data[table].find((entry) => entry.id === recordId);
    if (row) setModal({ type: 'detail', module: table, row });
    else setNotice({ error: true, message: 'This record is no longer available.' });
    setParams({}, { replace: true });
  }, [current, recordId, revision, setParams, table]);

  useEffect(() => {
    if (mobile) sidebar.current?.querySelector('button')?.focus();
  }, [mobile]);

  if (roleSlug !== 'owner' || rawModule !== module) return <Navigate to={`/owner/${module}`} replace />;

  const data = current?.data || {};
  const timezone = base?.school?.timezone ?? data.overview?.timezone;
  const renderName = base?.school?.school_name || 'FirstGear 360';
  const refresh = () => setRevision((value) => value + 1);
  const close = () => setModal(null);
  const dismiss = () => { setMobile(false); menuButton.current?.focus(); };
  const primary = module === 'Payments' ? ownerPaymentAction() : ownerCreate[module];
  const selectedGroup = Object.entries(groups).find(([, items]) => items.includes(module))?.[0];

  function go(target, id) {
    if (!allowed.includes(target)) return;
    close();
    setNotice(null);
    setMobile(false);
    navigate(`/owner/${target}${id ? '?record=' + encodeURIComponent(id) : ''}`);
  }

  function open(target, row) {
    if (row) setModal({ type: 'detail', module: target, row });
  }

  function actionDialog(action, defaults) {
    const parent = modal?.type === 'detail' ? modal : null;
    const preset = defaults ?? (action.method === 'patch' ? parent?.row : {});
    const membership = parent?.module === 'Users' && action.title === 'Edit membership' ? {
      is_active: parent.row.is_active,
      roles: data.Memberships?.filter((item) => item.user_id === parent.row.id)
        .map((item) => data.Roles?.find((entry) => entry.id === item.role_id)?.code).filter(Boolean),
    } : {};
    setModal({ type: 'action', action, parent, defaults: { ...preset, ...membership } });
  }

  function saved(result) {
    const parent = modal.parent;
    setModal(parent);
    refresh();
    setNotice({ message: modal.action === ownerPreview ? `${result.created} simulated reminders created.` : 'Saved to the school records.' });
  }

  const activeRow = modal?.type === 'detail'
    ? (data[modal.module]?.find((row) => row.id === modal.row.id) || modal.row) : null;
  return <>
    {mobile && <button className="scrim" aria-label="Dismiss menu" onClick={dismiss} />}
    <aside ref={sidebar} id="owner-modules" aria-label="Modules" className={mobile ? 'visible' : ''}
      onKeyDown={(event) => { if (mobile && event.key === 'Escape') dismiss(); }}>
      <h2><Icon icon={car} width={26} /> {renderName}</h2>
      <button className={module === 'Dashboard' ? 'selected' : ''} onClick={() => go('Dashboard')}>Dashboard</button>
      {Object.entries(groups).filter(([, links]) => links.some((link) => allowed.includes(link))).map(([group, links]) => (
        <details open key={group}><summary>{group}</summary>
          {links.filter((link) => allowed.includes(link)).map((link) => <button key={link}
            className={module === link ? 'selected' : ''} aria-current={module === link ? 'page' : undefined}
            onClick={() => go(link)}>{label(link)}</button>)}
        </details>
      ))}
    </aside>
    <div className="workspace">
      <header>
        <button className="hamburger" ref={menuButton} aria-label="Menu" aria-expanded={mobile}
          aria-controls="owner-modules" onClick={() => setMobile(!mobile)}><Icon icon={menu} /></button>
        <OwnerSearch key={module} go={go} />
        <button aria-label="Notifications" onClick={() => go('Notifications')}><Icon icon={bell} /> {base?.unread ?? '—'}</button>
        <span aria-label="Signed-in role">Owner</span>
        <button aria-label="Profile" className="selected" onClick={() => setModal({ type: 'profile' })}>
          {auth.user.name?.slice(0, 2).toUpperCase() || 'OW'}
        </button>
      </header>
      <main>
        <Breadcrumbs items={[
          { label: renderName, onClick: () => go('Dashboard') }, { label: 'Owner' },
          ...(selectedGroup ? [{ label: selectedGroup }] : []), { label: label(module) },
        ]} />
        <div className="row">
          <h1>{label(module)}</h1>
          {primary && <button className="primary" onClick={() => actionDialog(primary)}>+ {primary.title}</button>}
          {module === 'Notifications' && <button onClick={() => actionDialog(ownerPreview)}>{ownerPreview.title}</button>}
        </div>
        {notice && <p role={notice.error ? 'alert' : 'status'}>{notice.message}</p>}
        {(current?.errors.length > 0 || base?.error) && <p role="alert">
          {current?.errors.join('. ') || 'Some school details could not be loaded.'} <button onClick={refresh}>Retry</button>
        </p>}
        {module === 'Reports' && <OwnerReports timezone={timezone} revision={revision} report={report} setReport={setReport} />}
        {module === 'Notifications' && <OwnerNotificationPreferences preferences={data.Preferences || []} onAction={actionDialog} />}
        <div aria-busy={current?.revision !== revision}>
          {module === 'Dashboard' ? <>
            <OwnerDashboard overview={data.overview} data={data} go={go} />
            <OwnerReports timezone={timezone} revision={revision} showReportPicker={false} />
          </>
            : <OwnerTable key={table} module={table} data={data} timezone={timezone} open={open} unavailable={!data[table]} />}
        </div>
      </main>
    </div>
    {modal?.type === 'detail' && <Modal key={`detail-${modal.module}-${activeRow.id}`} title={label(modal.module)} close={close}>
      <OwnerDetail module={modal.module} row={activeRow} data={data} timezone={timezone} revision={revision}
        actions={ownerRowActions(modal.module, activeRow, data)} onAction={actionDialog} open={open} />
    </Modal>}
    {modal?.type === 'action' && <Modal key={`action-${modal.action.title}`} title={modal.action.title} close={() => setModal(modal.parent)}>
      <OwnerForm action={modal.action} defaults={modal.defaults} data={data}
        close={() => setModal(modal.parent)} onSaved={saved} />
    </Modal>}
    {modal?.type === 'profile' && <Modal title="My profile" close={close}>
      <p>{auth.user.name}</p><p>{auth.user.email}</p>
      <footer><button onClick={async () => {
        await auth.logout();
        navigate('/login', { replace: true });
      }}>Sign out</button></footer>
    </Modal>}
  </>;
}
