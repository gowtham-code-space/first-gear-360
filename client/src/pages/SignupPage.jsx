import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Icon } from '@iconify/react';
import car from '@iconify-icons/lucide/car';
import layoutDashboard from '@iconify-icons/lucide/layout-dashboard';
import bookOpen from '@iconify-icons/lucide/book-open';
import calendar from '@iconify-icons/lucide/calendar-days';
import progress from '@iconify-icons/lucide/chart-no-axes-combined';
import card from '@iconify-icons/lucide/id-card';
import arrow from '@iconify-icons/lucide/arrow-right';
import alertCircle from '@iconify-icons/lucide/circle-alert';
import { getRoleHomePath } from '../constants/roles.js';
import { ROUTES } from '../constants/routes.js';
import { useAuth } from '../hooks/useAuth.js';

const SIGNUP_PORTALS = [
  {
    id: 'learner',
    label: 'Learner',
    icon: bookOpen,
    heading: 'Learner registration',
    items: [
      {
        icon: calendar,
        title: 'Book lessons online',
        text: 'Choose available time slots and manage pickup details.',
      },
      {
        icon: progress,
        title: 'Track training skills',
        text: 'Review instructor feedback and mock theory results.',
      },
      {
        icon: card,
        title: 'Follow licence stages',
        text: 'Check document verification and RTO test readiness.',
      },
    ],
  },
  {
    id: 'owner',
    label: 'Owner',
    icon: layoutDashboard,
    heading: 'School owner setup',
    items: [
      {
        icon: calendar,
        title: 'Manage daily operations',
        text: 'Coordinate enquiries, trials, lessons, and instructors.',
      },
      {
        icon: progress,
        title: 'Monitor finances',
        text: 'Review invoices, GST billing, payments, and payroll.',
      },
      {
        icon: card,
        title: 'Track fleet & licensing',
        text: 'Keep maintenance schedules and RTO batches compliant.',
      },
    ],
  },
];

export function SignupPage() {
  const { user, isAuthenticated, loginWithGoogle, signupWithCredentials } = useAuth();
  const navigate = useNavigate();

  const [portal, setPortal] = useState('learner');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (isAuthenticated) {
    return <Navigate to={getRoleHomePath(user)} replace />;
  }

  const activeGroup =
    SIGNUP_PORTALS.find((group) => group.id === portal) || SIGNUP_PORTALS[0];

  async function handleSignupSubmit(event) {
    event.preventDefault();
    setError('');
    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim();

    if (trimmedName.length < 2) {
      setError('Enter your full name (at least 2 characters).');
      return;
    }
    if (!trimmedEmail) {
      setError('Enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }

    setSubmitting(true);
    try {
      const createdUser = await signupWithCredentials({
        fullName: trimmedName,
        email: trimmedEmail,
        password,
        portal,
      });
      navigate(getRoleHomePath(createdUser), { replace: true });
    } catch (err) {
      const message =
        err?.response?.data?.message ||
        'Could not create your account. Please verify your details and try again.';
      setError(message);
    } finally {
      setSubmitting(false);
    }
  }

  function handleGoogleSignup() {
    setError('');
    loginWithGoogle(portal, 'signup');
  }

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

          <Link
            to={ROUTES.LOGIN}
            className="text-sm font-medium text-primary no-underline hover:underline"
          >
            Sign in
          </Link>
        </nav>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-6 py-8 md:py-12">
        <div className="mx-auto grid w-full max-w-5xl grid-cols-1 items-start gap-10 md:grid-cols-[1.15fr_1fr] md:gap-14">
          <section
            aria-labelledby="signup-portal-heading"
            className="rounded-xl border border-border border-l-4 border-l-primary bg-surface p-8"
          >
            <h1
              id="signup-portal-heading"
              className="m-0 text-2xl font-semibold tracking-tight text-primary"
            >
              {activeGroup.heading}
            </h1>
            <p className="mt-2 mb-0 text-sm text-muted-foreground">
              Register an Owner or Learner account to access your FirstGear 360 workspace.
            </p>

            <div className="mt-6 space-y-5">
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

            <div className="mt-6 rounded-md border border-border bg-background p-3.5 text-xs text-muted-foreground">
              Instructors, receptionists, mechanics, and accountants are provisioned by the school and{' '}
              <Link to={ROUTES.LOGIN} className="font-medium text-primary underline">
                sign in here
              </Link>
              .
            </div>
          </section>

          <section
            aria-labelledby="signup-heading"
            className="w-full rounded-xl border border-border bg-surface p-6 sm:p-7"
          >
            <h2
              id="signup-heading"
              className="m-0 text-xl font-semibold tracking-tight text-foreground"
            >
              Create account
            </h2>
            <p className="mt-1.5 text-sm text-muted-foreground">
              Sign up with your details or register using Google.
            </p>

            <div
              role="radiogroup"
              aria-label="Account role"
              className="mt-4 grid grid-cols-2 gap-2.5"
            >
              {SIGNUP_PORTALS.map((group) => {
                const selected = portal === group.id;
                return (
                  <button
                    key={group.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setPortal(group.id)}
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

            {error ? (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-md border border-error/30 bg-error/10 px-3.5 py-2.5 text-sm text-error"
              >
                <Icon icon={alertCircle} width={17} className="mt-0.5 shrink-0" />
                <span>{error}</span>
              </div>
            ) : null}

            <form onSubmit={handleSignupSubmit} className="mt-4 space-y-3.5" noValidate>
              <div>
                <label
                  htmlFor="signup-fullname"
                  className="mb-1.5 block text-sm font-medium text-foreground"
                >
                  Full name
                </label>
                <input
                  id="signup-fullname"
                  type="text"
                  autoComplete="name"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Enter your full name"
                  className="w-full"
                />
              </div>

              <div>
                <label
                  htmlFor="signup-email"
                  className="mb-1.5 block text-sm font-medium text-foreground"
                >
                  Email
                </label>
                <input
                  id="signup-email"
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
                  htmlFor="signup-password"
                  className="mb-1.5 block text-sm font-medium text-foreground"
                >
                  Password
                </label>
                <input
                  id="signup-password"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  className="w-full"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="primary min-h-[44px] w-full font-medium"
              >
                <span>{submitting ? 'Creating account...' : `Sign up as ${activeGroup.label}`}</span>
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
              onClick={handleGoogleSignup}
              className="min-h-[44px] w-full font-medium text-foreground"
            >
              <span>Sign up with Google ({activeGroup.label})</span>
              <Icon icon={arrow} width={16} />
            </button>

            <p className="mt-4 mb-0 text-center text-sm text-muted-foreground">
              Already have an account?{' '}
              <Link
                to={ROUTES.LOGIN}
                className="font-medium text-primary no-underline hover:underline"
              >
                Sign in
              </Link>
            </p>
          </section>
        </div>
      </main>

      <footer className="border-t border-border bg-surface px-6 py-4 text-sm text-muted-foreground">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
          <span>FirstGear Driving School · Pune</span>
          <Link to={ROUTES.LOGIN} className="text-primary no-underline hover:underline">
            Back to sign in
          </Link>
        </div>
      </footer>
    </div>
  );
}
