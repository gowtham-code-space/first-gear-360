export const ROLES = Object.freeze({
  ADMIN: 'ADMIN',
  MANAGER: 'MANAGER',
  USER: 'USER',
});

export const SCHOOL_ROLES = Object.freeze({
  owner: {
    code: 'owner',
    slug: 'owner',
    appRole: 'Owner',
    label: 'Owner',
    defaultModule: 'Dashboard',
  },
  learner: {
    code: 'learner',
    slug: 'learner',
    appRole: 'Learner',
    label: 'Learner',
    defaultModule: 'Dashboard',
  },
  instructor: {
    code: 'instructor',
    slug: 'instructor',
    appRole: 'Instructor',
    label: 'Instructor',
    defaultModule: 'Dashboard',
  },
  receptionist: {
    code: 'receptionist',
    slug: 'receptionist',
    appRole: 'Receptionist',
    label: 'Receptionist',
    defaultModule: 'Dashboard',
  },
  fleet_manager: {
    code: 'fleet_manager',
    slug: 'mechanic',
    appRole: 'Mechanic',
    label: 'Mechanic',
    defaultModule: 'Dashboard',
  },
  accountant: {
    code: 'accountant',
    slug: 'accountant',
    appRole: 'Accountant',
    label: 'Accountant',
    defaultModule: 'Dashboard',
  },
});

export function getUserRoleConfig(user) {
  const codes = user?.roles || [];
  for (const code of codes) {
    if (Object.hasOwn(SCHOOL_ROLES, code)) {
      return SCHOOL_ROLES[code];
    }
  }
  return null;
}

export function getRoleHomePath(user) {
  const config = getUserRoleConfig(user);
  if (!config) return '/unauthorized';
  return `/${config.slug}/${config.defaultModule}`;
}
