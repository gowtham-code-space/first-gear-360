export const fields = {
  Dashboard: '',
  Enquiries: 'name phone course source timing date staff status notes',
  Trials:
    'learner phone course date time instructor vehicle pickup status feedback',
  Learners:
    'name phone course instructor status birth email address emergency timing pickup date verified',
  Courses: 'name price lessons minutes type services status',
  Enrollments: 'learner course date plan initial signature',
  Lessons:
    'learner date time instructor vehicle status kind pickup woman attendance notes',
  Instructors:
    'name phone gender qualification shift status experience rate leave',
  Progress:
    'learner date instructor steering clutch braking gears observation traffic reversing hill confidence readiness feedback improvement focus',
  Practice: 'name category minutes passing',
  Questions: 'test question correct alternative distractor explanation',
  Attempts: 'learner test date score status review',
  Licences: 'learner reference issued verified status staff remarks',
  RTO: 'learner date instructor vehicle status remarks extra retest',
  Vehicles:
    'name registration type model instructor status odometer service insurance documents',
  Maintenance:
    'vehicle date time issue severity reporter mechanic status cost notes',
  Fines: 'reference vehicle date time driver amount description status',
  Invoices: 'learner date due description quantity price government gst status',
  Payments: 'invoice amount method date reference notes',
  Expenses: 'category amount date vehicle notes',
  Payroll: 'instructor month bonus status',
  Feedback: 'learner instructor rating feedback date status',
  Notifications: 'message date learner related status',
  Settings: 'name address opens closes hours extraPrice gst methods channels',
  Users: 'name email role status',
};
export const groups = {
  Admissions: ['Enquiries', 'Trials', 'Learners', 'Courses', 'Enrollments'],
  Training: [
    'Lessons',
    'Instructors',
    'Progress',
    'Practice',
    'Questions',
    'Attempts',
  ],
  Licensing: ['Licences', 'RTO'],
  Fleet: ['Vehicles', 'Maintenance', 'Fines'],
  Finance: ['Invoices', 'Payments', 'Expenses', 'Payroll'],
  Administration: ['Reports', 'Notifications', 'Feedback', 'Settings', 'Users'],
};
export const titles = {
  Trials: 'Trial Lessons',
  Lessons: 'Lesson Calendar',
  Progress: 'Learner Progress',
  Practice: 'Practice Tests',
  Licences: 'Licence Management',
  RTO: 'RTO Tests',
  Fines: 'Traffic Fines',
  Attempts: 'Test Results',
};
const ownerHiddenModules = [
  'Enquiries', 'Trials', 'Lessons', 'Progress', 'Practice', 'Questions', 'Attempts', 'Maintenance', 'Fines',
];

export const roles = {
  Owner: Object.keys(fields).filter((module) => !ownerHiddenModules.includes(module)).concat('Reports'),
  Receptionist:
    'Enquiries Learners Lessons Vehicles Licences RTO Invoices Payments Feedback',
  Learner:
    'Courses Lessons Practice Attempts Licences Invoices Payments Feedback',
  Instructor: 'Lessons Learners Progress Maintenance Feedback',
  Mechanic: 'Vehicles',
  Accountant: 'Invoices Payments Expenses',
};
export const statuses = {
  Enquiries:
    'New|Contacted|Trial Scheduled|Trial Completed|Interested|Enrolled|Not Interested',
  Trials: 'Scheduled|Completed|Cancelled|Converted to Enrollment',
  Lessons:
    'Scheduled|Confirmed|In Progress|Completed|Cancelled|Late Cancelled|Rescheduled|No Show|Needs rescheduling',
  Licences:
    'Documents Pending|Documents Collected|Documents Verified|Application Pending|Learner’s Licence Issued|Waiting Period|Eligible for Test|RTO Test Scheduled|Test Passed|Test Failed|Retest Pending|Licence Completed',
  RTO: 'Scheduled|Passed|Failed',
  Vehicles: 'Available|Assigned|Under Maintenance|Breakdown|Inactive',
  Maintenance: 'Breakdown|Pending repair|Under Maintenance|Completed',
  Fines: 'Manual investigation|Unpaid|Paid',
  Invoices: 'Unpaid|Draft|Cancelled',
  Payroll: 'Pending|Paid',
  Feedback: 'Submitted|Reviewed',
  Notifications: 'Unread|Read',
  Instructors: 'Available|Absent|Inactive',
};
export const docs = [
  'Identity proof',
  'Address proof',
  'Photograph',
  'Learner’s licence',
  'Enrollment form',
  'Digital signature',
];
export const list = (n, f) => Array.from({ length: n }, (_, i) => f(i));
export const day = (
  n = 0,
  d = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Kolkata' }),
) => new Date(Date.parse(d) + 86400000 * n).toISOString().slice(0, 10);
export const money = (n) =>
  '₹' + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 });
export const sum = (a, f) => a.reduce((s, r) => s + Number(f(r) || 0), 0);
export const find = (a, name) => a.find((x) => x.name === name) || {};
export const active = (r) =>
  ![
    'Cancelled',
    'Late Cancelled',
    'Completed',
    'No Show',
    'Converted to Enrollment',
  ].includes(r.status);
export function seed() {
  const d = Object.fromEntries(Object.keys(fields).map((k) => [k, []]));
  const add = (k, ...values) => {
    const row = Object.fromEntries(
      fields[k].split(' ').map((f, i) => [f, values[i] ?? '']),
    );
    row.id = k.slice(0, 3).toUpperCase() + '-' + (1001 + d[k].length);
    d[k].push(row);
    return row;
  };
  add(
    'Settings',
    'FirstGear Driving School',
    'Baner',
    '06:00',
    '20:00',
    3,
    450,
    '',
    'Cash|UPI|Card',
    'SMS, WhatsApp, Email',
  );
  add(
    'Courses',
    'Car + Licence',
    10500,
    20,
    45,
    'Car',
    'Home pickup, theory, 4 simulator sessions, licence assistance, RTO tracking and test vehicle',
    'Active',
  );
  add(
    'Courses',
    'Car Learner',
    7500,
    20,
    45,
    'Car',
    'Home pickup, theory and 4 simulator sessions',
    'Active',
  );
  add(
    'Courses',
    'Two-Wheeler',
    3500,
    10,
    30,
    'Scooter',
    'Road signs classes',
    'Active',
  );
  add('Courses', 'Refresher', 700, 1, 60, 'Car', 'Per lesson', 'Active');
  const phone = (i) => '900000' + String(i).padStart(4, '0');
  'Meera Joshi|Arjun Rao|Neha Kale|Dev Shah|Isha More|Rohan Sen|Aditi Jain|Sameer Das|Nisha Roy|Karan Patil'
    .split('|')
    .forEach((name, i) =>
      add(
        'Instructors',
        name,
        phone(i),
        i % 2 ? 'Man' : 'Woman',
        'Both',
        i < 5 ? 'Morning' : 'Evening',
        i === 9 ? 'Absent' : 'Available',
        3 + i,
        250 + i * 10,
      ),
    );
  list(18, (i) =>
    add(
      'Vehicles',
      i < 12 ? 'Car ' + (i + 1) : 'Scooter ' + (i - 11),
      'MH 12 FG ' + (3101 + i),
      i < 12 ? 'Car' : 'Scooter',
      i < 12 ? 'Dual-control Swift' : 'Honda Activa',
      d.Instructors[i % 10].name,
      i === 11 ? 'Under Maintenance' : 'Available',
      12000 + i * 271,
      day(i + 1),
      day(10 + i * 9),
      'Demo RC ' + i,
    ),
  );
  const names =
      'Anaya Aarav Kavya Om Diya Ishaan Mira Kabir Sia Aditya Tara Varun'.split(
        ' ',
      ),
    surnames =
      'Patil Kulkarni Desai Naik Joshi Bhat Singh Jain More Rao Shah Kale'.split(
        ' ',
      );
  list(132, (i) => {
    const name = names[i % 12] + ' ' + surnames[Math.floor(i / 12)],
      course = d.Courses[[0, 1, 2, 0, 1, 3][i % 6]],
      date = day(-i % 30),
      teacher = d.Instructors[i % 4].name;
    if (i % 5 === 0 || i >= 120)
      add(
        'Enquiries',
        name,
        phone(i + 100),
        course.name,
        ['Phone call', 'Walk-in', 'WhatsApp', 'Online enquiry'][i % 4],
        'Morning',
        date,
        'Priya',
        i < 120 ? 'Enrolled' : i === 121 ? 'Trial Scheduled' : 'New',
      );
    if (i >= 120) return;
    add(
      'Learners',
      name,
      phone(i + 100),
      course.name,
      teacher,
      'Active',
      '1999-04-12',
      'student' + i + '@example.com',
      'Baner',
      phone(500 + i),
      'Morning',
      'Baner',
      date,
      'Yes',
    );
    d.Learners.at(-1).files = Object.fromEntries(
      docs.map((k) => [k, 'Sample ' + k]),
    );
    add(
      'Enrollments',
      name,
      course.name,
      date,
      'Installments',
      course.price / 2,
      name,
    );
    const bill = add(
      'Invoices',
      name,
      date,
      day(14, date),
      course.name,
      1,
      course.price,
      0,
      '',
      'Unpaid',
    );
    add(
      'Payments',
      bill.id,
      i % 3 ? course.price : course.price / 2,
      ['UPI', 'Cash', 'Card'][i % 3],
      date,
      'DEMO-' + i,
    );
    if (i < 30 && course.lessons > 1) {
      const time =
          String(7 + Math.floor((i % 15) / 4)).padStart(2, '0') + ':00',
        v =
          course.type === 'Car'
            ? 'Car ' + ((i % 4) + 7)
            : 'Scooter ' + ((i % 4) + 1);
      add(
        'Lessons',
        name,
        day(i < 15 ? 0 : 1),
        time,
        teacher,
        v,
        i % 2 ? 'Scheduled' : 'Confirmed',
        'Practical',
        'Baner',
        'No',
      );
      add(
        'Lessons',
        name,
        day(i < 15 ? -1 : -2),
        time,
        teacher,
        v,
        'Completed',
        'Practical',
        'Baner',
        'No',
        'Present',
      );
    }
    if (i % 12 === 0) {
      add(
        'Licences',
        name,
        'PN-' + (901 + i),
        day(-45 - i),
        'Yes',
        i < 48 ? 'Test Passed' : 'RTO Test Scheduled',
        'Priya',
      );
      add(
        'RTO',
        name,
        day(i < 48 ? -3 : i / 12),
        teacher,
        'Car 7',
        i < 48 ? 'Passed' : 'Scheduled',
      );
    }
  });
  add(
    'Trials',
    d.Enquiries[25].name,
    phone(221),
    'Car Learner',
    day(1),
    '11:30',
    d.Instructors[0].name,
    'Car 2',
    'Aundh',
    'Scheduled',
  );
  add(
    'Progress',
    'Anaya Patil',
    day(-1),
    'Meera Joshi',
    4,
    3,
    4,
    3,
    4,
    3,
    2,
    2,
    4,
    'Developing',
    'Good lane control',
    'Reverse parking',
    'Mirror checks',
  );
  add('Practice', 'Road basics', 'Road signs', 5, 70);
  add(
    'Questions',
    'Road basics',
    'Which shape represents STOP?',
    'Octagon',
    'Circle',
    'Triangle',
    'STOP uses eight sides.',
  );
  add(
    'Questions',
    'Road basics',
    'Which colour signals stop?',
    'Red',
    'Green',
    'Blue',
    'Red means stop.',
  );
  add(
    'Maintenance',
    'Car 12',
    day(),
    '06:15',
    'Brake inspection',
    'High',
    'Dev Shah',
    'Raj',
    'Under Maintenance',
    850,
  );
  add(
    'Fines',
    'FN-71',
    'Car 3',
    day(-1),
    '08:10',
    'Unconfirmed',
    500,
    'Parking',
    'Manual investigation',
  );
  list(30, (i) =>
    add(
      'Expenses',
      i % 3 ? 'Fuel' : 'Vehicle service',
      750 + 43 * i,
      day(-i),
      'Car ' + (1 + (i % 12)),
    ),
  );
  add(
    'Feedback',
    'Anaya Patil',
    'Meera Joshi',
    5,
    'Clear instructions during parking practice.',
    day(),
    'Submitted',
  );
  list(5, (i) => {
    const date = day(-31 * (i + 1)),
      name = d.Learners[i].name;
    const b = add(
      'Invoices',
      name,
      date,
      date,
      'Prior refresher lessons',
      i + 1,
      700,
      0,
      '',
      'Unpaid',
    );
    add('Payments', b.id, 700 * (i + 1), 'UPI', date, 'HIST-' + i);
    add('Expenses', 'Office expenses', 450 + i * 120, date);
  });
  add(
    'Notifications',
    'Assessment available · Steering and parking',
    day(),
    'Anaya Patil',
    'Progress',
    'Unread',
  );
  add('Users', 'Priya Desai', 'priya@example.com', 'Receptionist', 'Active');
  return d;
}
