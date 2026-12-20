import { apiClient } from '../../api/axios.js';

export const learnerLists = {
  Courses: '/learner/courses',
  Enrollments: '/enrollments',
  Documents: '/learner-documents',
  Lessons: '/lessons',
  Progress: '/assessments',
  Practice: '/learner/practice-tests',
  Attempts: '/practice-attempts',
  Licences: '/licences',
  RTO: '/rto-tests',
  Invoices: '/invoices',
  Payments: '/payments',
  Feedback: '/feedback',
  Notifications: '/notifications',
};

export async function read(path, signal, params) {
  const response = await apiClient.get(path, { signal, params });
  return response.data.data;
}

export async function list(path, signal) {
  const items = [];
  let after;
  do {
    const page = await read(path, signal, { after, limit: 100 });
    items.push(...page.items);
    after = page.nextAfter;
  } while (after);
  return items;
}

export async function command(path, body = {}, config = {}) {
  const response = await apiClient.post(path, body, {
    ...config,
    headers: { 'Idempotency-Key': crypto.randomUUID(), ...config.headers },
  });
  return response.data.data;
}

export function uploadDocument(enrollmentId, type, file) {
  return command(`/enrollments/${enrollmentId}/documents/upload`, file, {
    params: { file_name: file.name, document_type: type },
    headers: { 'Content-Type': file.type },
  });
}

export async function downloadDocument(document) {
  const response = await apiClient.get(`/learner-documents/${document.id}/file`, { responseType: 'blob' });
  const url = URL.createObjectURL(response.data);
  const link = window.document.createElement('a');
  link.href = url;
  link.download = document.file_name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function errorText(error) {
  return error?.response?.data?.errors?.[0]?.message ||
    error?.response?.data?.message || error?.message || 'Could not complete the request.';
}
