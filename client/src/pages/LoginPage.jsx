import { useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Icon } from '@iconify/react';
import car from '@iconify-icons/lucide/car';
import calendar from '@iconify-icons/lucide/calendar-days';
import progress from '@iconify-icons/lucide/chart-no-axes-combined';
import card from '@iconify-icons/lucide/id-card';
import arrow from '@iconify-icons/lucide/arrow-right';
import { useAuth } from '../hooks/useAuth';

const features = [
  [
    calendar,
    'Plan lessons',
    'Book a time, choose an instructor and check your pickup location.',
  ],
  [
    progress,
    'Track progress',
    'Review feedback and see which skills to practise next.',
  ],
  [
    card,
    'Prepare for your licence',
    'Practise road signs and check your RTO test date.',
  ],
];

export function LoginPage() {
  const { loginWithGoogle } = useAuth();
  const [params] = useSearchParams();
  const help = useRef(null);
  return (
    <div className="portal">
      <nav aria-label="Portal navigation">
        <strong>
          <Icon icon={car} width={28} />
          FirstGear 360
        </strong>
        <a href="#about">About</a>
        <button onClick={() => help.current.showModal()}>Sign-in help</button>
      </nav>
      <main>
        <h1>
          Welcome to{' '}
          <span>
            FirstGear 360
            <svg aria-hidden="true" viewBox="0 0 300 20">
              <path
                d="M3 10 Q94 0 296 6 Q195 6 94 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="4"
                strokeLinecap="round"
              />
            </svg>
          </span>
        </h1>
        <div className="portal-columns">
          <section id="about">
            <h2>Driving school portal</h2>
            {features.map(([icon, title, text]) => (
              <div className="portal-feature" key={title}>
                <Icon icon={icon} width={22} />
                <div>
                  <strong>{title}</strong>
                  <p>{text}</p>
                </div>
              </div>
            ))}
          </section>
          <section className="portal-access">
            <h2>Sign in</h2>
            <p>
              Use the Google account you registered with FirstGear Driving
              School.
            </p>
            {params.has('error') && (
              <p role="alert">Google sign-in failed. Please try again.</p>
            )}
            <button className="primary" onClick={loginWithGoogle}>
              Continue with Google <Icon icon={arrow} />
            </button>
            <div className="portal-divider">or</div>
            <a href="/">Explore demo</a>
            <small>Try the portal with sample records.</small>
          </section>
        </div>
      </main>
      <footer>
        FirstGear Driving School · Pune <a href="#about">About the portal</a>
      </footer>
      <dialog ref={help} aria-labelledby="help-title">
        <h2 id="help-title">Sign-in help</h2>
        <p>
          Choose Continue with Google, then select the account you use at
          school. If the wrong account appears, choose “Use another account” on
          Google’s sign-in screen.
        </p>
        <p>For a preview without an account, choose Explore demo.</p>
        <button onClick={() => help.current.close()}>Close</button>
      </dialog>
    </div>
  );
}
