import { useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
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
import { getRoleHomePath } from '../constants/roles.js';
import { ROUTES } from '../constants/routes.js';
import { useAuth } from '../hooks/useAuth.js';

const PORTAL_GROUPS = [
  {
    id: 'owner',
    backendPortal: 'owner',
    label: 'Owner',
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
    backendPortal: 'learner',
    label: 'Learners',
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
    backendPortal: 'other',
    label: 'Others',
    icon: users,
    heading: 'Staff portal',
    items: [
      {
        icon: calendar,
        title: 'Role-scoped workspace',
        text: 'Access modules tailored for instructors, receptionists, mechanics or accountants.',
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
  const { user, isAuthenticated, loginWithGoogle, loginWithCredentials } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const helpDialogRef = useRef(null);

  const [portalGroup, setPortalGroup] = useState('learners');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (isAuthenticated) {
    return <Navigate to={getRoleHomePath(user)} replace />;
  }

  const activeGroup =
    PORTAL_GROUPS.find((group) => group.id === portalGroup) || PORTAL_GROUPS[1];

  async function handlePasswordSignIn(event) {
    event.preventDefault();
    setError('');
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError('Enter both your email address and password.');
      return;
    }

    setSubmitting(true);
    try {
      const signedInUser = await loginWithCredentials({
        email: trimmedEmail,
        password,
      });
      navigate(getRoleHomePath(signedInUser), { replace: true });
    } catch (err) {
      const message =
        err?.response?.data?.message ||
        'Sign-in failed. Check your email and password and try again.';
      setError(message);
    } finally {
      setSubmitting(false);
    }
  }

  function handleGoogleSignIn() {
    setError('');
    loginWithGoogle(activeGroup.backendPortal, 'signin');
  }

  const oauthFailed = params.has('error');

  return (
    <div className="min-h-dvh flex flex-col bg-background text-foreground">
      <header className="border-b border-border bg-surface">
        <nav
          aria-label="Portal navigation"
          className="mx-auto flex max-w-6xl items-center justify-between gap-6 px-6 py-3.5"
        >
          <Link
            to={ROUTES.LOGIN}
            className="flex items-center gap-2.5 text-lg font-semibold tracking-tight text-foreground no-underline"
          >
            <Icon icon={car} width={22} className="text-primary" />
            <span>FirstGear 360</span>
          </Link>

          <div className="flex items-center gap-4">
            <Link
              to={ROUTES.SIGNUP}
              className="text-sm font-medium text-primary no-underline hover:underline"
            >
              Sign up
            </Link>
            <button
              type="button"
              onClick={() => helpDialogRef.current?.showModal()}
              className="px-3.5 py-2 text-sm font-medium text-foreground"
            >
              Sign-in help
            </button>
          </div>
        </nav>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-6 py-8 md:py-12">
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

        <div className="mx-auto mt-10 grid w-full max-w-5xl grid-cols-1 items-start gap-10 md:grid-cols-[1.15fr_1fr] md:gap-14">
          <section
            id="about"
            aria-labelledby="portal-heading"
            className="rounded-xl border border-border border-l-4 border-l-primary bg-surface p-8"
          >
            <h2
              id="portal-heading"
              className="m-0 text-xl font-semibold tracking-tight text-primary"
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
                    <strong className="block text-sm font-semibold text-foreground">
                      {item.title}
                    </strong>
                    <p className="mt-1 mb-0 text-sm leading-snug text-muted-foreground">
                      {item.text}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section
            aria-labelledby="auth-heading"
            className="w-full rounded-xl border border-border bg-surface p-6 sm:p-7"
          >
            <div className="flex items-baseline justify-between gap-4">
              <h2
                id="auth-heading"
                className="m-0 text-xl font-semibold tracking-tight text-foreground"
              >
                Sign in
              </h2>
              <Link
                to={ROUTES.SIGNUP}
                className="text-sm font-medium text-primary no-underline hover:underline"
              >
                Create account
              </Link>
            </div>

            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Enter your school credentials or sign in with your registered Google account.
            </p>

            <div
              role="radiogroup"
              aria-label="Account type for Google sign-in"
              className="mt-4 grid grid-cols-3 gap-2"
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
                    className={`${selected ? 'selected' : ''} gap-1.5 px-2.5 py-2 text-sm`}
                    style={
                      selected
                        ? { borderColor: 'var(--color-primary)', borderWidth: '2px' }
                        : undefined
                    }
                  >
                    <Icon icon={group.icon} width={16} />
                    <span>{group.label}</span>
                  </button>
                );
              })}
            </div>

            {portalGroup === 'others' ? (
              <p className="mt-2.5 mb-0 text-xs text-muted-foreground">
                Staff roles (Instructor, Receptionist, Accountant, Mechanic) sign in here and open their assigned workspace automatically.
              </p>
            ) : null}

            {(error || oauthFailed) ? (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-md border border-error/30 bg-error/10 px-3.5 py-2.5 text-sm text-error"
              >
                <Icon icon={alertCircle} width={17} className="mt-0.5 shrink-0" />
                <span>
                  {error ||
                    'Google sign-in failed. Choose the matching account type or complete Sign up first.'}
                </span>
              </div>
            ) : null}

            <form onSubmit={handlePasswordSignIn} className="mt-4 space-y-3.5" noValidate>
              <div>
                <label
                  htmlFor="login-email"
                  className="mb-1.5 block text-sm font-medium text-foreground"
                >
                  Email
                </label>
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full"
                />
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="mb-1.5 block text-sm font-medium text-foreground"
                >
                  Password
                </label>
                <input
                  id="login-password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="primary min-h-[44px] w-full font-medium"
              >
                <span>{submitting ? 'Signing in...' : 'Sign in'}</span>
                <Icon icon={arrow} width={16} />
              </button>
            </form>

            <div className="my-4 flex items-center gap-3 text-xs text-muted-foreground">
              <span className="h-px flex-1 bg-border" />
              <span>or</span>
              <span className="h-px flex-1 bg-border" />
            </div>

            <button
              type="button"
              onClick={handleGoogleSignIn}
              className="min-h-[44px] w-full font-medium text-foreground"
            >
              <span>Continue with Google ({activeGroup.label})</span>
              <Icon icon={arrow} width={16} />
            </button>

            <p className="mt-4 mb-0 text-center text-sm text-muted-foreground">
              New Owner or Learner?{' '}
              <Link
                to={ROUTES.SIGNUP}
                className="font-medium text-primary no-underline hover:underline"
              >
                Sign up
              </Link>
            </p>
          </section>
        </div>
      </main>

      <footer className="border-t border-border bg-surface px-6 py-4 text-sm text-muted-foreground">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
          <span>FirstGear Driving School · Pune</span>
          <a href="#about" className="text-primary no-underline hover:underline">
            About the portal
          </a>
        </div>
      </footer>

      <dialog
        ref={helpDialogRef}
        aria-labelledby="help-title"
        className="w-[min(460px,92vw)] rounded-xl border border-border bg-surface p-6 text-foreground backdrop:bg-foreground/40"
      >
        <h2 id="help-title" className="m-0 text-xl font-semibold">
          Sign-in help
        </h2>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          Sign in with your email and password, or choose{' '}
          <strong className="text-foreground">Owner</strong>,{' '}
          <strong className="text-foreground">Learners</strong>, or{' '}
          <strong className="text-foreground">Others</strong> and select{' '}
          <strong className="text-foreground">Continue with Google</strong>.
        </p>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          New Owner and Learner accounts should register on the{' '}
          <Link to={ROUTES.SIGNUP} className="text-primary underline">
            Sign up
          </Link>{' '}
          page first.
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
