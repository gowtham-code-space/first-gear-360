import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '@iconify/react';
import arrowRight from '@iconify-icons/lucide/arrow-right';
import bookOpen from '@iconify-icons/lucide/book-open';
import calendarDays from '@iconify-icons/lucide/calendar-days';
import car from '@iconify-icons/lucide/car';
import check from '@iconify-icons/lucide/check';
import clipboardCheck from '@iconify-icons/lucide/clipboard-check';
import fileCheck from '@iconify-icons/lucide/file-check';
import gauge from '@iconify-icons/lucide/layout-dashboard';
import menu from '@iconify-icons/lucide/menu';
import shieldCheck from '@iconify-icons/lucide/shield-check';
import users from '@iconify-icons/lucide/users';
import wallet from '@iconify-icons/lucide/wallet';
import wrench from '@iconify-icons/lucide/wrench';
import xIcon from '@iconify-icons/lucide/x';
import { getRoleHomePath } from '../constants/roles.js';
import { ROUTES } from '../constants/routes.js';
import { useAuth } from '../hooks/useAuth.js';

const PREVIEW_ROLES = [
  {
    id: 'Owner',
    label: 'Owner',
    modules: ['Dashboard', 'Enquiries', 'Lessons', 'Licences', 'Vehicles', 'Invoices', 'Reports'],
    metricLabel: 'Monthly capacity',
    metricValue: '~120 learners',
    secondaryLabel: 'Fleet active',
    secondaryValue: '12 cars · 6 scooters',
    rows: [
      { ref: 'LRN-0142', title: 'Car + Licence · Morning slot', meta: '06:45 – 07:30 · Car 04', status: 'Confirmed' },
      { ref: 'RTO-0038', title: '30-day wait completed · Test ready', meta: 'Assigned Car 02', status: 'Eligible' },
      { ref: 'INV/2026/0118', title: 'Split payment · UPI + Cash', meta: '₹10,500 · GST separated', status: 'Paid' },
    ],
  },
  {
    id: 'Learner',
    label: 'Learner',
    modules: ['Dashboard', 'Lessons', 'Practice', 'Licences', 'Invoices', 'Feedback'],
    metricLabel: 'Course package',
    metricValue: '20 lessons',
    secondaryLabel: 'Lesson slot',
    secondaryValue: '45 min · Home pickup',
    rows: [
      { ref: 'LSN-0409', title: 'Parallel parking & hill control', meta: 'Tomorrow · 07:00 – 07:45', status: 'Confirmed' },
      { ref: 'TST-0014', title: 'Road signs mock test', meta: 'Score 18 / 20', status: 'Passed' },
      { ref: 'LIC-0091', title: 'Learner licence wait period', meta: 'Day 22 of 30 · 6-mo validity', status: 'Tracking' },
    ],
  },
  {
    id: 'Instructor',
    label: 'Instructor',
    modules: ['Dashboard', 'Lessons', 'Learners', 'Progress', 'Maintenance', 'Feedback'],
    metricLabel: 'Daily window',
    metricValue: '6 AM – 8 PM',
    secondaryLabel: 'Team size',
    secondaryValue: '10 instructors',
    rows: [
      { ref: 'LSN-0412', title: 'Clutch & gear progression log', meta: 'Car 07 · 45-min slot', status: 'In progress' },
      { ref: 'VEH-0007', title: 'Tyre pressure warning reported', meta: 'Routed to Mechanic', status: 'Flagged' },
      { ref: 'ASM-0204', title: 'Evening batch skill ratings', meta: 'Steering · Braking · Traffic', status: 'Recorded' },
    ],
  },
  {
    id: 'Mechanic',
    label: 'Mechanic',
    modules: ['Dashboard', 'Vehicles', 'Maintenance'],
    metricLabel: 'Dual-control fleet',
    metricValue: '18 vehicles',
    secondaryLabel: 'Breakdown SLA',
    secondaryValue: 'Instant reassign',
    rows: [
      { ref: 'MNT-0061', title: 'Car 07 · 06:15 AM breakdown', meta: 'Lessons moved to Car 09', status: 'Assigned' },
      { ref: 'SRV-0029', title: 'Periodic brake & clutch service', meta: 'Odometer 42,100 km', status: 'Scheduled' },
      { ref: 'INS-0012', title: 'Policy renewal reminder', meta: 'Scooter 03 · Due in 14d', status: 'Tracked' },
    ],
  },
];

const WORKFLOWS = [
  {
    icon: users,
    title: 'Enquiries & one-time enrollment',
    description:
      'Capture phone and walk-in enquiries, schedule trial lessons, and collect ID, address, photo, and e-signature once per learner.',
  },
  {
    icon: calendarDays,
    title: 'Conflict-free scheduling (6 AM – 8 PM)',
    description:
      'Coordinate 45-minute car and 30-minute scooter slots with home pick-up and woman-instructor preferences, plus a 3-hour cancellation cutoff.',
  },
  {
    icon: clipboardCheck,
    title: 'Skill logs & road-sign practice tests',
    description:
      'Record steering, clutch, braking, and traffic ratings after each session while learners complete mobile road-sign practice tests.',
  },
  {
    icon: fileCheck,
    title: 'RTO licence pipeline',
    description:
      'Track document verification, the mandatory 30-day learner-to-test wait, 6-month licence validity, and test-day school car assignments.',
  },
  {
    icon: wrench,
    title: 'Fleet, breakdowns & traffic fines',
    description:
      'Centralize servicing, insurance reminders, and fuel logs. Reassign lessons during early-morning breakdowns and trace fines to active drivers.',
  },
  {
    icon: wallet,
    title: 'GST billing & instructor payouts',
    description:
      'Record split payments across cash, card, and UPI, separate government licence fees from taxed school fees, and calculate instructor payouts.',
  },
];

const COURSES = [
  {
    name: 'Two-Wheeler',
    price: '₹3,500',
    unit: '10 lessons · 30 min each',
    summary: 'Scooter riding lessons paired with road signs class.',
    features: [
      '10 practical riding lessons (30 min)',
      'Dedicated scooter fleet (6 scooters)',
      'Road signs & traffic rules class',
      'Progress tracking per session',
    ],
    featured: false,
  },
  {
    name: 'Car Learner',
    price: '₹7,500',
    unit: '20 lessons · 45 min each',
    summary: 'Dual-control car training with theory and simulator sessions.',
    features: [
      '20 driving lessons (45 min) in dual-control cars',
      'Home pick-up & woman-instructor option',
      '4 simulator sessions & theory classes',
      'Extra lessons available at ₹450 / lesson',
    ],
    featured: false,
  },
  {
    name: 'Car + Licence',
    price: '₹10,500',
    unit: '20 lessons + RTO support',
    summary: 'Complete Car Learner curriculum plus end-to-end licence handling.',
    features: [
      'Everything in Car Learner (20 lessons + simulator)',
      'Licence application & document verification',
      '30-day wait tracking & RTO test booking',
      'Practised school car assigned on test day',
    ],
    featured: true,
  },
  {
    name: 'Refresher',
    price: '₹700',
    unit: 'per 1-hour lesson',
    summary: 'Focused 1-hour confidence sessions for existing licence holders.',
    features: [
      '60-minute practical session',
      'Highway, parking, or traffic focus',
      'Flexible morning or evening slots',
      'Instant booking without package lock-in',
    ],
    featured: false,
  },
];

const ROLE_CARDS = [
  {
    icon: gauge,
    name: 'Owner',
    scope: 'Full school operations, enquiries, fleet compliance, GST billing, payroll, and analytics.',
  },
  {
    icon: bookOpen,
    name: 'Learner',
    scope: 'Lesson calendar, credit balance, instructor feedback, road-sign tests, and licence status.',
  },
  {
    icon: calendarDays,
    name: 'Instructor',
    scope: 'Daily 6 AM – 8 PM schedule, assigned learners, skill assessments, and breakdown reports.',
  },
  {
    icon: users,
    name: 'Receptionist',
    scope: 'Enquiries, trial bookings, enrollments, RTO batches, invoices, and fee collection.',
  },
  {
    icon: wrench,
    name: 'Mechanic',
    scope: 'Instructor-reported breakdowns, vehicle servicing, repair costs, and fleet availability.',
  },
  {
    icon: wallet,
    name: 'Accountant',
    scope: 'Split payments, GST-separated invoices, school expenses, instructor payroll, and reports.',
  },
];

export function LandingPage() {
  const { user, isAuthenticated } = useAuth();
  const [activePreview, setActivePreview] = useState('Owner');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const selectedPreview =
    PREVIEW_ROLES.find((item) => item.id === activePreview) || PREVIEW_ROLES[0];
  const workspacePath = isAuthenticated ? getRoleHomePath(user) : ROUTES.LOGIN;

  return (
    <div className="min-h-dvh bg-background text-foreground">
      {/* Sticky Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-border bg-surface">
        <nav
          aria-label="Primary navigation"
          className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-3.5 sm:px-10"
        >
          <Link
            to={ROUTES.HOME}
            className="flex items-center gap-2.5 text-lg font-semibold tracking-tight text-foreground no-underline"
          >
            <Icon icon={car} width={22} className="text-primary" />
            <span>FirstGear 360</span>
          </Link>

          <div className="hidden items-center gap-7 md:flex">
            <a href="#preview" className="text-sm font-medium text-muted-foreground no-underline hover:text-foreground">
              Preview
            </a>
            <a href="#workflows" className="text-sm font-medium text-muted-foreground no-underline hover:text-foreground">
              Workflows
            </a>
            <a href="#courses" className="text-sm font-medium text-muted-foreground no-underline hover:text-foreground">
              Courses
            </a>
            <a href="#roles" className="text-sm font-medium text-muted-foreground no-underline hover:text-foreground">
              Roles
            </a>
          </div>

          <div className="hidden items-center gap-2.5 md:flex">
            {isAuthenticated ? (
              <Link
                to={workspacePath}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground no-underline hover:opacity-85"
              >
                <span>Open workspace</span>
                <Icon icon={arrowRight} width={16} />
              </Link>
            ) : (
              <>
                <Link
                  to={ROUTES.LOGIN}
                  className="inline-flex min-h-[40px] items-center rounded-md border border-border bg-surface px-4 py-2 text-sm font-medium text-foreground no-underline hover:bg-surface-raised"
                >
                  Sign in
                </Link>
                <Link
                  to={ROUTES.SIGNUP}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground no-underline hover:opacity-85"
                >
                  <span>Get started</span>
                  <Icon icon={arrowRight} width={16} />
                </Link>
              </>
            )}
          </div>

          <button
            type="button"
            aria-label={mobileNavOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={mobileNavOpen}
            onClick={() => setMobileNavOpen((open) => !open)}
            className="min-h-[40px] min-w-[40px] md:hidden"
          >
            <Icon icon={mobileNavOpen ? xIcon : menu} width={18} />
          </button>
        </nav>

        {mobileNavOpen ? (
          <div className="border-t border-border bg-surface px-6 py-4 md:hidden">
            <div className="flex flex-col gap-3">
              <a href="#preview" onClick={() => setMobileNavOpen(false)} className="text-sm font-medium text-foreground no-underline">
                Preview
              </a>
              <a href="#workflows" onClick={() => setMobileNavOpen(false)} className="text-sm font-medium text-foreground no-underline">
                Workflows
              </a>
              <a href="#courses" onClick={() => setMobileNavOpen(false)} className="text-sm font-medium text-foreground no-underline">
                Courses
              </a>
              <a href="#roles" onClick={() => setMobileNavOpen(false)} className="text-sm font-medium text-foreground no-underline">
                Roles
              </a>
              <div className="mt-2 flex flex-col gap-2">
                {isAuthenticated ? (
                  <Link
                    to={workspacePath}
                    className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground no-underline"
                  >
                    <span>Open workspace</span>
                    <Icon icon={arrowRight} width={16} />
                  </Link>
                ) : (
                  <>
                    <Link
                      to={ROUTES.LOGIN}
                      className="inline-flex min-h-[42px] items-center justify-center rounded-md border border-border bg-surface px-4 py-2 text-sm font-medium text-foreground no-underline"
                    >
                      Sign in
                    </Link>
                    <Link
                      to={ROUTES.SIGNUP}
                      className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground no-underline"
                    >
                      <span>Get started</span>
                      <Icon icon={arrowRight} width={16} />
                    </Link>
                  </>
                )}
              </div>
            </div>
          </div>
        ) : null}
      </header>

      {/* Split Hero + Live Workspace Preview */}
      <main>
        <section className="mx-auto max-w-6xl px-6 py-14 sm:px-10 lg:py-20">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-[1.05fr_1.15fr] lg:gap-12">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1 text-xs font-medium text-foreground">
                <span className="h-2 w-2 rounded-full bg-primary" aria-hidden="true" />
                <span>Driving School Operations Platform</span>
              </div>

              <h1 className="mt-5 mb-0 text-4xl font-bold tracking-tight text-foreground sm:text-5xl lg:leading-[1.06]">
                One operational backbone from{' '}
                <span className="text-primary">first enquiry to licence</span>
              </h1>

              <p className="mt-4 max-w-[58ch] text-base leading-relaxed text-muted-foreground">
                Replace WhatsApp threads, paper folders, and whiteboard timetables. Manage enquiries,
                6 AM – 8 PM dual-control scheduling, RTO wait periods, fleet breakdowns, and GST billing in one place.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link
                  to={isAuthenticated ? workspacePath : ROUTES.SIGNUP}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground no-underline hover:opacity-85"
                >
                  <span>{isAuthenticated ? 'Go to your workspace' : 'Create account'}</span>
                  <Icon icon={arrowRight} width={16} />
                </Link>
                <Link
                  to={ROUTES.LOGIN}
                  className="inline-flex min-h-[44px] items-center rounded-md border border-border bg-surface px-5 py-2.5 text-sm font-medium text-foreground no-underline hover:bg-surface-raised"
                >
                  Sign in with email or Google
                </Link>
              </div>

              <ul className="mt-7 flex flex-wrap gap-x-6 gap-y-2 p-0 text-sm text-muted-foreground list-none">
                <li className="inline-flex items-center gap-1.5">
                  <Icon icon={check} width={16} className="text-success" />
                  <span>6 role-scoped portals</span>
                </li>
                <li className="inline-flex items-center gap-1.5">
                  <Icon icon={check} width={16} className="text-success" />
                  <span>RTO 30-day wait tracking</span>
                </li>
                <li className="inline-flex items-center gap-1.5">
                  <Icon icon={check} width={16} className="text-success" />
                  <span>GST & split payments</span>
                </li>
              </ul>
            </div>

            {/* Interactive Product App Mock */}
            <div
              id="preview"
              className="overflow-hidden rounded-xl border border-border bg-surface"
            >
              <div className="flex items-center justify-between border-b border-border bg-surface-raised px-4 py-2.5">
                <div className="flex items-center gap-1.5" aria-hidden="true">
                  <span className="h-2.5 w-2.5 rounded-full bg-border" />
                  <span className="h-2.5 w-2.5 rounded-full bg-border" />
                  <span className="h-2.5 w-2.5 rounded-full bg-border" />
                </div>
                <span className="font-mono text-xs text-muted-foreground">
                  firstgear360 / {selectedPreview.id.toLowerCase()}
                </span>
                <span className="rounded-sm bg-teal px-2 py-0.5 font-mono text-[11px] font-medium text-white">
                  LIVE SCHEMA
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5 border-b border-border bg-surface px-4 py-2.5" role="tablist" aria-label="Role workspace preview">
                {PREVIEW_ROLES.map((item) => {
                  const active = item.id === selectedPreview.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setActivePreview(item.id)}
                      className={`min-h-[34px] rounded-md px-3 py-1 text-xs font-medium ${
                        active
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-surface text-foreground hover:bg-surface-raised'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-[150px_1fr]">
                <div className="rounded-md border border-border bg-background p-3">
                  <div className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
                    Modules
                  </div>
                  <ul className="mt-2.5 space-y-1.5 p-0 text-xs list-none">
                    {selectedPreview.modules.map((mod, idx) => (
                      <li
                        key={mod}
                        className={`rounded-sm px-2 py-1 ${
                          idx === 0
                            ? 'bg-primary/15 font-medium text-primary'
                            : 'text-muted-foreground'
                        }`}
                      >
                        {mod}
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-md border border-border bg-background p-3">
                      <div className="text-xs text-muted-foreground">{selectedPreview.metricLabel}</div>
                      <div className="mt-1 text-lg font-bold tabular-nums text-foreground">
                        {selectedPreview.metricValue}
                      </div>
                    </div>
                    <div className="rounded-md border border-border bg-background p-3">
                      <div className="text-xs text-muted-foreground">{selectedPreview.secondaryLabel}</div>
                      <div className="mt-1 text-lg font-bold tabular-nums text-teal">
                        {selectedPreview.secondaryValue}
                      </div>
                    </div>
                  </div>

                  <div className="overflow-hidden rounded-md border border-border">
                    <div className="bg-surface-raised px-3 py-2 font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
                      Active Queue
                    </div>
                    <div className="divide-y divide-border bg-surface">
                      {selectedPreview.rows.map((row) => (
                        <div key={row.ref} className="flex items-center justify-between gap-3 px-3 py-2.5">
                          <div className="min-w-0">
                            <div className="truncate text-xs font-medium text-foreground">
                              <span className="mr-2 font-mono text-muted-foreground">{row.ref}</span>
                              {row.title}
                            </div>
                            <div className="mt-0.5 truncate text-xs text-muted-foreground">{row.meta}</div>
                          </div>
                          <span className="shrink-0 rounded-full border border-primary/30 bg-primary/15 px-2.5 py-0.5 text-[11px] font-medium text-primary">
                            {row.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Core Workflows */}
        <section id="workflows" className="border-y border-border bg-surface py-16 lg:py-24">
          <div className="mx-auto max-w-6xl px-6 sm:px-10">
            <div className="max-w-2xl">
              <p className="m-0 font-mono text-xs uppercase tracking-widest text-primary">
                Core Workflows
              </p>
              <h2 className="mt-2 mb-0 text-3xl font-bold tracking-tight text-foreground">
                Every stage of a driving school in one system
              </h2>
              <p className="mt-3 mb-0 text-base text-muted-foreground">
                Built around daily school operations for 12 dual-control cars, 6 scooters, 10 instructors, and ~120 new learners each month.
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
              {WORKFLOWS.map((item) => (
                <article
                  key={item.title}
                  className="rounded-xl border border-border bg-background p-6"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-md bg-primary/15 text-primary">
                    <Icon icon={item.icon} width={20} />
                  </div>
                  <h3 className="mt-4 mb-0 text-lg font-semibold text-foreground">
                    {item.title}
                  </h3>
                  <p className="mt-2 mb-0 text-sm leading-relaxed text-muted-foreground">
                    {item.description}
                  </p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Courses & Billing Structure */}
        <section id="courses" className="bg-background py-16 lg:py-24">
          <div className="mx-auto max-w-6xl px-6 sm:px-10">
            <div className="max-w-2xl">
              <p className="m-0 font-mono text-xs uppercase tracking-widest text-primary">
                Course Catalogue
              </p>
              <h2 className="mt-2 mb-0 text-3xl font-bold tracking-tight text-foreground">
                Structured courses and transparent billing
              </h2>
              <p className="mt-3 mb-0 text-base text-muted-foreground">
                Standardized lesson durations, automatic credit countdowns, and GST invoices that separate government fees from school charges.
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-4">
              {COURSES.map((course) => (
                <article
                  key={course.name}
                  className={`flex flex-col rounded-xl border bg-surface p-6 ${
                    course.featured ? 'border-2 border-primary' : 'border-border'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="m-0 text-lg font-semibold text-foreground">{course.name}</h3>
                    {course.featured ? (
                      <span className="rounded-sm bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground">
                        Most complete
                      </span>
                    ) : null}
                  </div>

                  <div className="mt-4 flex items-baseline gap-2">
                    <span className="text-3xl font-bold tabular-nums text-foreground">
                      {course.price}
                    </span>
                  </div>
                  <div className="mt-1 font-mono text-xs text-muted-foreground">{course.unit}</div>

                  <p className="mt-3 text-sm leading-snug text-muted-foreground">
                    {course.summary}
                  </p>

                  <ul className="mt-4 mb-6 flex-1 space-y-2.5 p-0 text-sm text-foreground list-none">
                    {course.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2">
                        <Icon icon={check} width={16} className="mt-0.5 shrink-0 text-success" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>

                  <Link
                    to={isAuthenticated ? workspacePath : ROUTES.SIGNUP}
                    className={`inline-flex min-h-[40px] items-center justify-center rounded-md px-4 py-2 text-sm font-medium no-underline ${
                      course.featured
                        ? 'bg-primary text-primary-foreground hover:opacity-85'
                        : 'border border-border bg-surface text-foreground hover:bg-surface-raised'
                    }`}
                  >
                    {isAuthenticated ? 'Open workspace' : 'Get started'}
                  </Link>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 6 Role-Scoped Portals */}
        <section id="roles" className="border-y border-border bg-surface py-16 lg:py-24">
          <div className="mx-auto max-w-6xl px-6 sm:px-10">
            <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
              <div className="max-w-2xl">
                <p className="m-0 font-mono text-xs uppercase tracking-widest text-primary">
                  Role-Based Access
                </p>
                <h2 className="mt-2 mb-0 text-3xl font-bold tracking-tight text-foreground">
                  Six dedicated workspaces, routed by account email
                </h2>
                <p className="mt-3 mb-0 text-base text-muted-foreground">
                  Sign in once with your email and password or Google account. Your role is resolved from the school directory and opens your workspace directly.
                </p>
              </div>
              <div className="inline-flex items-center gap-2 rounded-md border border-border bg-background px-3.5 py-2 text-xs font-medium text-foreground">
                <Icon icon={shieldCheck} width={16} className="text-primary" />
                <span>JWT access + rotating HttpOnly sessions</span>
              </div>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {ROLE_CARDS.map((item) => (
                <div
                  key={item.name}
                  className="rounded-xl border border-border bg-background p-5"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-md bg-primary/15 text-primary">
                      <Icon icon={item.icon} width={18} />
                    </div>
                    <h3 className="m-0 text-base font-semibold text-foreground">{item.name}</h3>
                  </div>
                  <p className="mt-3 mb-0 text-sm leading-relaxed text-muted-foreground">
                    {item.scope}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Final CTA Band */}
        <section className="bg-background py-16 lg:py-20">
          <div className="mx-auto max-w-4xl px-6 text-center sm:px-10">
            <h2 className="m-0 text-3xl font-bold tracking-tight text-foreground">
              Ready to open your FirstGear 360 workspace?
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-base text-muted-foreground">
              Sign in with your assigned school email or create an Owner or Learner account to begin.
            </p>
            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <Link
                to={isAuthenticated ? workspacePath : ROUTES.LOGIN}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-primary px-6 py-2.5 text-sm font-medium text-primary-foreground no-underline hover:opacity-85"
              >
                <span>{isAuthenticated ? 'Open workspace' : 'Sign in'}</span>
                <Icon icon={arrowRight} width={16} />
              </Link>
              {!isAuthenticated ? (
                <Link
                  to={ROUTES.SIGNUP}
                  className="inline-flex min-h-[44px] items-center rounded-md border border-border bg-surface px-6 py-2.5 text-sm font-medium text-foreground no-underline hover:bg-surface-raised"
                >
                  Create account
                </Link>
              ) : null}
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-border bg-foreground text-background">
        <div className="mx-auto flex max-w-6xl flex-col justify-between gap-6 px-6 py-10 sm:flex-row sm:items-center sm:px-10">
          <div>
            <div className="flex items-center gap-2 text-base font-semibold">
              <Icon icon={car} width={20} />
              <span>FirstGear 360</span>
            </div>
            <p className="mt-1.5 mb-0 text-sm text-background/70">
              Driving school operations, scheduling, RTO tracking, fleet, and GST billing.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-sm text-background/70">
            <a href="#workflows" className="text-background/70 no-underline hover:text-background">
              Workflows
            </a>
            <a href="#courses" className="text-background/70 no-underline hover:text-background">
              Courses
            </a>
            <a href="#roles" className="text-background/70 no-underline hover:text-background">
              Roles
            </a>
            <Link to={ROUTES.LOGIN} className="text-background/70 no-underline hover:text-background">
              Sign in
            </Link>
            <Link to={ROUTES.SIGNUP} className="text-background/70 no-underline hover:text-background">
              Sign up
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
