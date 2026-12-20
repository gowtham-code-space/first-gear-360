import { apiClient } from './axios.js';
import { fields } from '../model.js';

const root = '/instructor';
const title = (value) => value?.replaceAll('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase()) || '';
export const readiness = {
  needs_practice: 'Needs practice',
  progressing: 'Developing',
  ready_for_review: 'Ready for review',
};

export function instructorError(error) {
  return error.response?.data?.errors?.[0]?.message || error.response?.data?.message ||
    (error.isAxiosError ? 'Cannot reach the instructor service. Please retry.' : error.message);
}

export function instructorData(payload) {
  const { profile, lessons, learners, assessments, ratings, skills } = payload;
  const instructor = profile.full_name;
  const timeZone = profile.timezone;
  const date = (value) => new Date(value).toLocaleDateString('sv-SE', { timeZone });
  const time = (value) => new Date(value).toLocaleTimeString('en-GB', {
    timeZone, hour: '2-digit', minute: '2-digit',
  });
  const history = (x) => {
    const created = x.created_at || x.assessed_at || x.reported_at;
    const updated = x.updated_at || x.read_at;
    const stamp = (v) => new Date(v).toLocaleString('en-IN', { timeZone, dateStyle: 'medium', timeStyle: 'short' });
    return [
      ...(created ? ['Created · ' + stamp(created)] : []),
      ...(updated && updated !== created ? [(x.read_at ? 'Read' : 'Updated') + ' · ' + stamp(updated)] : []),
    ];
  };
  const names = new Map(learners.map((p) => [p.id, p.full_name]));
  const courses = new Map();
  const vehicles = new Map();
  const byLesson = new Map();
  let teachingMs = 0;
  const calendar = lessons.map((x) => {
    if (x.status === 'completed') {
      const actual = x.actual_start_at && x.actual_end_at;
      teachingMs += Math.max(0, new Date(actual ? x.actual_end_at : x.ends_at)
        - new Date(actual ? x.actual_start_at : x.starts_at));
    }
    if (x.course && !courses.has(x.learner_id)) courses.set(x.learner_id, x.course);
    if (x.vehicle_id) vehicles.set(x.vehicle_id, {
      id: x.vehicle_id, name: x.vehicle, status: title(x.vehicle_status),
      service: x.service_due_date?.slice(0, 10),
    });
    const lesson = {
      id: x.id, learnerId: x.learner_id, learner: names.get(x.learner_id) || x.learner_name || 'Trial',
      instructor, date: date(x.starts_at), time: time(x.starts_at), end: time(x.ends_at),
      vehicle: x.vehicle, course: x.course, kind: title(x.lesson_type), history: history(x),
      pickup: x.pickup_location, attendance: title(x.attendance_status), notes: x.notes || '',
      status: x.status === 'needs_reschedule' ? 'Needs rescheduling' : title(x.status),
    };
    byLesson.set(x.id, lesson);
    return lesson;
  });
  const bySkill = new Map(skills.map((skill) => [skill.id, skill]));
  const scores = new Map();
  for (const r of ratings) {
    const skill = bySkill.get(r.skill_id);
    if (!skill) continue;
    if (!scores.has(r.assessment_id)) scores.set(r.assessment_id, {});
    scores.get(r.assessment_id)[skill.id] = Number(r.rating) / 20;
  }
  const related = {
    lesson: 'Lessons', lessons: 'Lessons', feedback: 'Feedback',
    breakdown: 'Maintenance', breakdowns: 'Maintenance', lesson_assessments: 'Progress',
  };
  return {
    ...Object.fromEntries(Object.keys(fields).map((key) => [key, []])),
    profile, skills, shifts: payload.shifts, leaves: payload.leaves,
    teachingHours: Number((teachingMs / 3600000).toFixed(2)),
    Settings: [{ name: profile.school_name, channels: 'In-app' }],
    Instructors: [{ id: profile.id, name: instructor }],
    Vehicles: [...vehicles.values()],
    Lessons: calendar,
    Learners: learners.map((x) => ({
      id: x.id, name: x.full_name, code: x.learner_code, phone: x.phone,
      course: courses.get(x.id), instructor, status: title(x.status), date: date(x.created_at),
    })),
    Progress: assessments.filter((x) => byLesson.has(x.lesson_id)).map((x) => {
      const lesson = byLesson.get(x.lesson_id);
      return {
        id: x.id, lessonId: x.lesson_id, learnerId: lesson.learnerId, learner: lesson.learner,
        date: lesson.date, time: lesson.time, instructor, scores: scores.get(x.id) || {}, history: history(x),
        readiness: readiness[x.readiness], feedback: x.feedback, improvement: x.improvement_areas,
        focus: x.next_lesson_focus,
      };
    }),
    Maintenance: payload.reports.map((x) => ({
      id: x.id, vehicle: x.vehicle, reporter: instructor, date: date(x.reported_at), time: time(x.reported_at),
      issue: x.issue_description, severity: title(x.severity), mechanic: x.mechanic,
      status: ({ reported: 'Breakdown', assigned: 'Pending repair', in_repair: 'Under Maintenance',
        resolved: 'Completed' })[x.status] || title(x.status),
      cost: x.cost, resolution: x.resolution, hasFile: Boolean(Number(x.has_file)), history: history(x),
    })),
    Feedback: payload.feedback.map((x) => ({
      id: x.id, learner: x.full_name, instructor, rating: x.rating, feedback: x.comment,
      date: date(x.created_at), status: title(x.status), history: history(x),
    })),
    Notifications: payload.notifications.map((x) => ({
      id: x.id, message: x.message, date: date(x.created_at), record: x.entity_id,
      related: related[x.entity_type], status: x.read_at ? 'Read' : 'Unread', history: history(x),
    })),
  };
}

export async function loadInstructor(signal) {
  const { data } = await apiClient.get(root + '/workspace', { signal });
  return instructorData(data.data);
}

export async function instructorCommand(path, body, key, method = 'post') {
  const result = await apiClient.request({
    method, url: path, data: body, headers: { 'Idempotency-Key': key },
  });
  return result.data.data;
}

export function saveInstructor(k, row, lessonId, body, key) {
  if (k === 'Maintenance' && row.id) {
    return instructorCommand(root + '/breakdowns/' + row.id, body, key, 'patch');
  }
  const operation = { Lessons: 'status', Progress: 'assessment', Maintenance: 'breakdowns' }[k];
  return instructorCommand(root + '/lessons/' + lessonId + '/' + operation, body, key);
}

export function attachReport(id, file, key) {
  return apiClient.post(root + '/breakdowns/' + id + '/file', file, {
    params: { file_name: file.name },
    headers: { 'Content-Type': file.type, 'Idempotency-Key': key },
  });
}

export async function downloadReport(id) {
  const response = await apiClient.get(root + '/breakdowns/' + id + '/file', { responseType: 'blob' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(response.data);
  link.download = 'report-' + id + '.' + ({ 'image/png': 'png', 'image/jpeg': 'jpg' }[response.data.type] || 'pdf');
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
