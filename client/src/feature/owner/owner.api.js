import { apiClient } from '../../api/axios.js';

export const ownerResources = {
  Learners: '/learners', Courses: '/courses', Enrollments: '/enrollments', Instructors: '/owner/instructors',
  InstructorProfiles: '/owner/instructors',
  Licences: '/licences', RTO: '/rto-tests', Vehicles: '/owner/vehicles', Invoices: '/invoices', Payments: '/payments',
  Expenses: '/expenses', Payroll: '/payroll', Notifications: '/notifications', Feedback: '/feedback',
  Settings: '/settings', Users: '/users',
  Roles: '/roles', Memberships: '/user-roles', Components: '/course-components', Hours: '/operating-hours',
  Shifts: '/instructor-shifts', Leaves: '/instructor-leaves', Attendance: '/instructor-attendance',
  LearnerDocuments: '/learner-documents', VehicleDocuments: '/vehicle-documents',
  Lines: '/invoice-lines', Installments: '/invoice-installments', Preferences: '/notification-preferences',
  Audits: '/audits',
};

export async function readOwner(path, signal, params) {
  const response = await apiClient.get(path, { signal, params });
  return response.data.data;
}

export async function listOwner(resource, signal) {
  const items = [];
  let after;
  do {
    const page = await readOwner(ownerResources[resource], signal, { limit: 100, after });
    items.push(...page.items);
    after = page.nextAfter;
  } while (after);
  return resource === 'InstructorProfiles'
    ? items.filter((item) => item.profile_id).map((item) => ({ ...item, id: item.profile_id }))
    : items;
}

export async function loadOwnerLists(resources, signal) {
  const lists = await Promise.all([...new Set(resources)].map(async (resource) => [resource, await listOwner(resource, signal)]));
  return Object.fromEntries(lists);
}

export async function saveOwner(action, values, key) {
  const path = typeof action.path === 'function' ? action.path(values) : action.path;
  if (action.upload) {
    const { file, ...details } = action.body(values);
    const response = await apiClient.post(path, file, {
      params: { ...details, file_name: file.name },
      headers: { 'Content-Type': file.type, 'Idempotency-Key': key },
    });
    return response.data.data;
  }
  const response = await apiClient.request({
    method: action.method || 'post', url: path, data: action.body ? action.body(values) : values,
    headers: { 'Idempotency-Key': key },
  });
  return response.data.data;
}

export async function downloadOwnerFile(path, filename) {
  const { data } = await apiClient.get(path, { responseType: 'blob' });
  const url = URL.createObjectURL(data);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ownerError(error) {
  return error.response?.data?.errors?.map((item) => [item.field, item.message].filter(Boolean).join(' ')).join('. ') ||
    error.response?.data?.message || error.message || 'The request could not be completed.';
}
