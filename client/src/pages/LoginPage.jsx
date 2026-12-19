import { useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Icon } from '@iconify/react';
import car from '@iconify-icons/lucide/car';
import layoutDashboard from '@iconify-icons/lucide/layout-dashboard';
import bookOpen from '@iconify-icons/lucide/book-open';
import users from '@iconify-icons/lucide/users';
import calendar from '@iconify-icons/lucide/calendar-days';
import progress from '@iconify-icons/lucide/chart-no-axes-combined';
import card from '@iconify-icons/lucide/id-card';
import arrow from '@iconify-icons/lucide/arrow-right';
import alertCircle from '@iconify-icons/lucide/circle-alert';
import { useAuth } from '../hooks/useAuth';

const OTHER_ROLES = [
  { id: 'Instructor', label: 'Instructor' },
  { id: 'Receptionist', label: 'Receptionist' },
  { id: 'Accountant', label: 'Accountant' },
  { id: 'Mechanic', label: 'Mechanic' },
  { id: 'Parent', label: 'Parent / Guardian' },
];

const PORTAL_GROUPS = [
  {
    id: 'owner',
    label: 'Owner',
    role: 'Owner',
    icon: layoutDashboard,
    heading: 'Driving school portal',
    items: [
      {
        icon: calendar,
        title: 'Plan operations',
        text: 'Oversee enquiries, trials, lessons and instructor schedules.',
      },
      {
        icon: progress,
        title: 'Track revenue',
        text: 'Monitor invoices, GST billing, payments and payroll.',
      },
      {
        icon: card,
        title: 'Manage compliance',
        text: 'Keep vehicle servicing, insurance and RTO batches on track.',
      },
    ],
  },
  {
    id: 'learners',
    label: 'Learners',
    role: 'Learner',
    icon: bookOpen,
    heading: 'Driving school portal',
    items: [
      {
        icon: calendar,
        title: 'Plan lessons',
        text: 'Book a time, choose an instructor and check your pickup location.',
      },
      {
        icon: progress,
        title: 'Track progress',
        text: 'Review feedback and see which skills to practise next.',
      },
      {
        icon: card,
        title: 'Prepare for your licence',
        text: 'Practise road signs and check your RTO test date.',
      },
    ],
  },
  {
    id: 'others',
    label: 'Others',
    role: 'Instructor',
    icon: users,
    heading: 'Driving school portal',
    items: [
      {
        icon: calendar,
        title: 'Role-scoped workspace',
        text: 'Access modules tailored for instructors, staff, mechanics or parents.',
      },
      {
        icon: progress,
        title: 'Daily updates',
        text: 'Log lesson attendance, vehicle servicing or fee collections.',
      },
      {
        icon: card,
        title: 'Stay coordinated',
        text: 'Keep learners, vehicles and RTO schedules aligned.',
      },
    ],
  },
];

export function LoginPage() {
  const { loginWithGoogle } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const helpDialogRef = useRef(null);

  const [authMode, setAuthMode] = useState('signin');
  const [portalGroup, setPortalGroup] = useState('learners');
  const [otherRole, setOtherRole] = useState('Instructor');

  const activeGroup =
    PORTAL_GROUPS.find((group) => group.id === portalGroup) || PORTAL_GROUPS[1];
  const resolvedRole = portalGroup === 'others' ? otherRole : activeGroup.role;
  const isSignUp = authMode === 'signup';

  function persistSelection() {
    sessionStorage.demoRole = resolvedRole;
    sessionStorage.pendingPortalGroup = portalGroup;
    sessionStorage.pendingAuthMode = authMode;
  }

  function handleGoogleAuth() {
    persistSelection();
    loginWithGoogle();
  }

  function handleExploreDemo() {
    persistSelection();
    navigate('/');
  }

  return (
    <div className="min-h-dvh flex flex-col bg-surface text-foreground">
      {/* Top navigation bar */}
      <header className="border-b border-border bg-surface">
        <nav
          aria-label="Portal navigation"
          className="mx-auto flex max-w-6xl items-center justify-between gap-6 px-6 py-3.5"
        >
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              handleExploreDemo();
            }}
            className="flex items-center gap-2.5 font-semibold tracking-tight text-foreground no-underline"
            style={{ fontSize: '18px' }}
          >
            <Icon icon={car} width={24} className="text-primary" />
            <span>FirstGear 360</span>
          </a>

          <div className="flex items-center gap-6">
            <a
              href="#about"
              className="font-medium text-primary no-underline hover:underline"
              style={{ fontSize: '14px' }}
            >
              About
            </a>
            <button
              type="button"
              onClick={() => helpDialogRef.current?.showModal()}
              className="px-4 py-2 font-medium text-foreground"
              style={{ fontSize: '14px' }}
            >
              Sign-in help
            </button>
          </div>
        </nav>
      </header>

      {/* Main content */}
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-6 py-8 md:py-12">
        {/* Angled purple hero banner */}
        <div className="mx-auto w-full max-w-5xl">
          <div
            className="relative bg-primary px-6 py-7 text-center text-primary-foreground md:py-9"
            style={{
              clipPath: 'polygon(0 9%, 100% 0%, 97% 91%, 3% 100%)',
            }}
          >
            <h1
              className="m-0 font-bold italic tracking-tight"
              style={{ fontSize: 'clamp(26px, 3.2vw, 38px)', lineHeight: 1.15 }}
            >
              Welcome to{' '}
              <span className="relative inline-block">
                FirstGear 360
                <svg
                  aria-hidden="true"
                  viewBox="0 0 220 16"
                  fill="none"
                  className="mt-1 block h-3.5 w-full"
                  preserveAspectRatio="none"
                >
                  <path
                    d="M3 9 C60 2, 150 2, 217 6"
                    stroke="var(--color-gold)"
                    strokeWidth="3.5"
                    strokeLinecap="round"
                  />
                  <path
                    d="M42 13 C95 9, 155 9, 200 11"
                    stroke="var(--color-gold)"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />
                </svg>
              </span>
            </h1>
          </div>
        </div>

        {/* Two-column body matching reference proportions */}
        <div className="mx-auto mt-10 grid w-full max-w-5xl grid-cols-1 items-center gap-10 md:grid-cols-[1.2fr_1fr] md:gap-16">
          {/* Left: Driving school portal card */}
          <section
            id="about"
            aria-labelledby="portal-heading"
            className="rounded-2xl border border-border border-l-4 border-l-primary bg-primary/[0.05] p-8 sm:p-9"
          >
            <h2
              id="portal-heading"
              className="m-0 font-semibold tracking-tight text-primary"
              style={{ fontSize: '20px' }}
            >
              {activeGroup.heading}
            </h2>

            <div className="mt-5 space-y-5">
              {activeGroup.items.map((item) => (
                <div key={item.title} className="flex items-start gap-3.5">
                  <Icon
                    icon={item.icon}
                    width={20}
                    className="mt-0.5 shrink-0 text-primary"
                  />
                  <div>
                    <strong
                      className="block font-semibold text-foreground"
                      style={{ fontSize: '15px' }}
                    >
                      {item.title}
                    </strong>
                    <p
                      className="mt-1 mb-0 leading-snug text-muted-foreground"
                      style={{ fontSize: '14px' }}
                    >
                      {item.text}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Right: Sign in / Sign up with Owner / Learners / Others */}
          <section aria-labelledby="auth-heading" className="w-full">
            <div className="flex items-baseline justify-between gap-4">
              <h2
                id="auth-heading"
                className="m-0 font-semibold tracking-tight text-foreground"
                style={{ fontSize: '20px' }}
              >
                {isSignUp ? 'Sign up' : 'Sign in'}
              </h2>
              <div
                role="tablist"
                aria-label="Authentication mode"
                className="flex gap-4 text-sm"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={authMode === 'signin'}
                  onClick={() => setAuthMode('signin')}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    borderBottom:
                      authMode === 'signin'
                        ? '2px solid var(--color-primary)'
                        : '2px solid transparent',
                    borderRadius: 0,
                    minHeight: 'auto',
                    padding: '4px 2px',
                    color:
                      authMode === 'signin'
                        ? 'var(--color-primary)'
                        : 'var(--color-muted-foreground)',
                  }}
                >
                  Sign in
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={authMode === 'signup'}
                  onClick={() => setAuthMode('signup')}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    borderBottom:
                      authMode === 'signup'
                        ? '2px solid var(--color-primary)'
                        : '2px solid transparent',
                    borderRadius: 0,
                    minHeight: 'auto',
                    padding: '4px 2px',
                    color:
                      authMode === 'signup'
                        ? 'var(--color-primary)'
                        : 'var(--color-muted-foreground)',
                  }}
                >
                  Sign up
                </button>
              </div>
            </div>

            <p
              className="mt-2 leading-relaxed text-muted-foreground"
              style={{ fontSize: '14px' }}
            >
              {isSignUp
                ? 'Choose your role and register with your Google account.'
                : 'Use the Google account you registered with FirstGear Driving School.'}
            </p>

            {/* Owner / Learners / Others selector */}
            <div
              role="radiogroup"
              aria-label="Account type"
              className="mt-4 grid grid-cols-3 gap-2.5"
            >
              {PORTAL_GROUPS.map((group) => {
                const selected = portalGroup === group.id;
                return (
                  <button
                    key={group.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setPortalGroup(group.id)}
                    className={`${selected ? 'selected' : ''} gap-2 px-3 py-2.5 text-sm`}
                    style={
                      selected
                        ? { borderColor: 'var(--color-primary)', borderWidth: '2px' }
                        : undefined
                    }
                  >
                    <Icon icon={group.icon} width={17} />
                    <span>{group.label}</span>
                  </button>
                );
              })}
            </div>

            {portalGroup === 'others' ? (
              <div className="mt-3">
                <label htmlFor="other-role-select" className="sr-only">
                  Select staff or guardian role
                </label>
                <select
                  id="other-role-select"
                  value={otherRole}
                  onChange={(e) => setOtherRole(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-base text-foreground"
                >
                  {OTHER_ROLES.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            {params.has('error') ? (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-md border border-error/30 bg-error/10 px-3.5 py-2.5 text-sm text-error"
              >
                <Icon icon={alertCircle} width={17} className="mt-0.5 shrink-0" />
                <span>Google sign-in failed. Please try again.</span>
              </div>
            ) : null}

            {/* Primary Google Auth CTA using .primary so it is always solid purple */}
            <button
              type="button"
              onClick={handleGoogleAuth}
              className="primary mt-5 min-h-[46px] w-full font-medium"
              style={{ fontSize: '15px' }}
            >
              <span>
                {isSignUp
                  ? `Sign up with Google (${resolvedRole})`
                  : `Continue with Google (${resolvedRole})`}
              </span>
              <Icon icon={arrow} width={17} />
            </button>

            <div
              className="my-4 flex items-center gap-3 text-muted-foreground"
              style={{ fontSize: '13px' }}
            >
              <span className="h-px flex-1 bg-border" />
              <span>or</span>
              <span className="h-px flex-1 bg-border" />
            </div>

            <button
              type="button"
              onClick={handleExploreDemo}
              className="min-h-[46px] w-full font-medium text-primary"
              style={{ fontSize: '15px' }}
            >
              Explore demo
            </button>

            <p
              className="mt-3 text-center text-muted-foreground"
              style={{ fontSize: '13px' }}
            >
              Try the portal with sample records.
            </p>
          </section>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-border bg-background px-6 py-4 text-sm text-muted-foreground">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
          <span>FirstGear Driving School · Pune</span>
          <a href="#about" className="text-primary no-underline hover:underline">
            About the portal
          </a>
        </div>
      </footer>

      {/* Sign-in help modal */}
      <dialog
        ref={helpDialogRef}
        aria-labelledby="help-title"
        className="w-[min(460px,92vw)] rounded-xl border border-border bg-surface p-6 text-foreground backdrop:bg-foreground/40"
      >
        <h2 id="help-title" className="m-0 text-xl font-semibold">
          Sign-in help
        </h2>
        <p className="mt-3 text-base leading-relaxed text-muted-foreground">
          Choose <strong className="text-foreground">Owner</strong>,{' '}
          <strong className="text-foreground">Learners</strong>, or{' '}
          <strong className="text-foreground">Others</strong>, then select{' '}
          <strong className="text-foreground">Continue with Google</strong> and
          pick your school-registered Google account.
        </p>
        <p className="mt-2 text-base leading-relaxed text-muted-foreground">
          For a preview without an account, choose{' '}
          <strong className="text-foreground">Explore demo</strong>.
        </p>
        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={() => helpDialogRef.current?.close()}
            className="px-4 py-2 text-sm font-medium text-foreground"
          >
            Close
          </button>
        </div>
      </dialog>
    </div>
  );
}
