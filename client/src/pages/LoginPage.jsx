import { useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { Icon } from '@iconify/react';
import alertCircle from '@iconify-icons/lucide/circle-alert';
import arrow from '@iconify-icons/lucide/arrow-right';
import calendar from '@iconify-icons/lucide/calendar-days';
import car from '@iconify-icons/lucide/car';
import card from '@iconify-icons/lucide/id-card';
import shieldCheck from '@iconify-icons/lucide/shield-check';
import { getRoleHomePath } from '../constants/roles.js';
import { ROUTES } from '../constants/routes.js';
import { useAuth } from '../hooks/useAuth.js';

const HIGHLIGHTS = [
  {
    icon: shieldCheck,
    title: 'Automatic role routing',
    text: 'Sign in with your school email. Your workspace opens based on your assigned role.',
  },
  {
    icon: calendar,
    title: 'Daily operations & lessons',
    text: 'Access schedules, progress assessments, fleet status, or RTO pipelines in one place.',
  },
  {
    icon: card,
    title: 'Email or Google sign-in',
    text: 'Use your registered password or continue with Google using your school account.',
  },
];

export function LoginPage() {
  const { user, isAuthenticated, loginWithGoogle, loginWithCredentials } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const helpDialogRef = useRef(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (isAuthenticated) {
    return <Navigate to={getRoleHomePath(user)} replace />;
  }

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
    loginWithGoogle(undefined, 'signin');
  }

  const oauthFailed = params.has('error');

  return (
    <div className="account-page min-h-dvh flex flex-col bg-background text-foreground">
      <header className="border-b border-border bg-surface">
        <nav
          aria-label="Portal navigation"
          className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-2 sm:px-6"
        >
          <Link
            to={ROUTES.HOME}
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
        <h1 className="text-center text-primary">Welcome to FirstGear 360</h1>

        <div className="mx-auto mt-5 grid w-full max-w-5xl grid-cols-1 items-start gap-5 lg:grid-cols-2 lg:gap-8">
          <section
            id="about"
            aria-labelledby="portal-heading"
            className="rounded-md border border-border bg-surface p-5 sm:p-6"
          >
            <h2
              id="portal-heading"
              className="m-0 text-xl font-semibold tracking-tight text-primary"
            >
              Driving school portal
            </h2>

            <div className="mt-5 space-y-5">
              {HIGHLIGHTS.map((item) => (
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
            className="w-full rounded-md border border-border bg-surface p-5 sm:p-6"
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
              Enter your email and password or continue with Google. Your account opens the workspace assigned to your email.
            </p>

            {(error || oauthFailed) ? (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-md border border-error/30 bg-error/10 px-3.5 py-2.5 text-sm text-error"
              >
                <Icon icon={alertCircle} width={17} className="mt-0.5 shrink-0" />
                <span>
                  {error ||
                    'Google sign-in failed. Confirm your account is registered or complete Sign up first.'}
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
              <span>Continue with Google</span>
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
          <span>FirstGear Driving School</span>
          <Link to={ROUTES.HOME} className="text-primary no-underline hover:underline">
            Overview
          </Link>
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
          Enter your email and password or select{' '}
          <strong className="text-foreground">Continue with Google</strong>. The server checks your
          school email and redirects you to your assigned role workspace.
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
