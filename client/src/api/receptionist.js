import { apiClient } from './axios.js';
import { vehicleUsage } from '../operations.js';
import { fields } from '../model.js';

const title = (s) => s?.replaceAll('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase()) || '';
const dateOnly = (s) => s?.slice(0, 10);
const timing = (s) => s?.includes('T') ? s.slice(11,16) : s?.slice(0,5);

export function receptionistData(raw) {
  const timeZone = raw.school.timezone;
  const date = (s) => s && new Date(s).toLocaleDateString('sv-SE', { timeZone });
  const time = (s) => s && new Date(s).toLocaleTimeString('en-GB', { timeZone, hour:'2-digit', minute:'2-digit' });
  const index = (rows) => new Map(rows.map(x => [x.id,x]));
  const learners = index(raw.Learners), courses = index(raw.Courses), teachers = index(raw.Instructors);
  const cars = index(raw.Vehicles), staff = index(raw.Staff), leads = index(raw.Enquiries);
  const licenses = index(raw.Licences), lessons = index(raw.Lessons), invoices = index(raw.Invoices);
  const enrollment = index(raw.Enrollments);
  const learner = (id) => learners.get(id)?.full_name;
  const instructor = (id) => teachers.get(id)?.full_name;
  const vehicle = (id) => cars.get(id)?.name;
  const basic = (x) => ({ id:x.id, date:date(x.created_at), status:title(x.status) });
  const data = {
    ...Object.fromEntries(Object.keys(fields).map(k => [k, []])),
    raw, Settings: [{name:raw.school.school_name}],
    Enquiries: raw.Enquiries.map(x => ({
      ...basic(x), name:x.full_name, phone:x.phone, email:x.email, source:title(x.source),
      course:courses.get(x.interested_course_id)?.name, staff:staff.get(x.assigned_staff_id)?.full_name,
      timing:timing(x.preferred_time), pickup:x.pickup_location,
      followUp:x.next_followup_at && date(x.next_followup_at)+' '+time(x.next_followup_at),
    })),
    Learners: raw.Learners.map(x => {
      const e = raw.Enrollments.find(y => y.learner_id===x.id && y.status==='active');
      return { ...basic(x), name:x.full_name, code:x.learner_code, phone:x.phone, email:x.email,
        birth:dateOnly(x.dob), address:x.address, emergency:x.emergency_contact_phone,
        instructor:instructor(e?.preferred_instructor_id || x.preferred_instructor_id),
        course:courses.get(e?.course_id)?.name, verified:title(x.eligibility_status),
        timing:timing(x.preferred_time), pickup:x.pickup_location };
    }),
    Instructors: raw.Instructors.map(x => ({ ...basic(x), name:x.full_name })),
    Vehicles: raw.Vehicles.map(x => ({ ...basic(x), name:x.name, registration:x.registration_number,
      instructor:instructor(x.assigned_instructor_id), type:title(x.vehicle_type), model:x.model,
      odometer:x.odometer_km, service:dateOnly(x.service_due_date) })),
    Maintenance: raw.Reports.map(x => ({ ...basic(x), vehicle:vehicle(x.vehicle_id), reporter:x.full_name,
      issue:x.issue_description, date:date(x.reported_at), status:x.status==='resolved'?'Completed':title(x.status) })),
    Lessons: raw.Lessons.map(x => {
      const lead = leads.get(x.enquiry_id);
      const course = courses.get(enrollment.get(x.enrollment_id)?.course_id || lead?.interested_course_id);
      return { ...basic(x), learner:learner(x.learner_id) || lead?.full_name, instructor:instructor(x.instructor_id),
        vehicle:vehicle(x.vehicle_id), vehicleId:x.vehicle_id, course:course?.name, learningType:title(course?.vehicle_type),
        date:date(x.starts_at), time:time(x.starts_at), end:time(x.ends_at), kind:title(x.lesson_type),
        attendance:title(x.attendance_status), pickup:x.pickup_location, notes:x.notes };
    }),
    Licences: raw.Licences.map(x => ({ ...basic(x), learner:learner(x.learner_id), reference:x.application_reference,
      status:({ll_issued:'Learner\u2019s Licence Issued', rto_scheduled:'RTO Test Scheduled'})[x.status] || title(x.status),
      learnerLicence:x.learner_licence_reference, issued:dateOnly(x.issued_on), eligible:dateOnly(x.eligible_on),
      expiry:dateOnly(x.expires_on), verified:title(x.document_status), remarks:x.remarks })),
    RTO: raw.RTO.map(x => ({ id:x.id, learner:learner(licenses.get(x.licence_record_id)?.learner_id),
      date:date(x.scheduled_at), time:time(x.scheduled_at), instructor:instructor(lessons.get(x.lesson_id)?.instructor_id),
      vehicle:vehicle(lessons.get(x.lesson_id)?.vehicle_id), status:title(x.result), remarks:x.remarks })),
    Invoices: raw.Invoices.map(x => ({ id:x.id, reference:x.invoice_number, learner:learner(x.learner_id),
      date:dateOnly(x.issued_on), due:dateOnly(x.due_on), total:x.total_amount, paid:x.paid_amount,
      balance:x.outstanding_amount, status:title(x.status==='issued'?x.payment_status:x.status) })),
    Payments: raw.Payments.map(x => ({ ...basic(x), invoice:x.invoice_number || invoices.get(x.invoice_id)?.invoice_number, amount:x.amount,
      learner:learner(invoices.get(x.invoice_id)?.learner_id), method:title(x.payment_method),
      date:date(x.paid_at), reference:x.payment_reference })),
    Feedback: raw.Feedback.map(x => ({ ...basic(x), learner:learner(x.learner_id), instructor:instructor(x.instructor_id),
      feedback:x.comment, rating:x.rating })),
    Notifications: raw.Notifications.map(x => ({ ...basic(x), message:x.message, status:x.read_at?'Read':'Unread' })),
  };
  data.Vehicles = data.Vehicles.map(x => ({ ...x, ...vehicleUsage(data,x) }));
  return data;
}

export async function loadReceptionist(signal) {
  const response = await apiClient.get('/receptionist/workspace', {signal});
  return receptionistData(response.data.data);
}
