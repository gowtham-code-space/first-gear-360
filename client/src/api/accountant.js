import { apiClient } from './axios.js';
import { API_ORIGIN } from './config.js';
import { fields } from '../model.js';

const base = API_ORIGIN + '/api/accountant/';
const date = (value) => value?.slice(0, 10) || '';
const localDate = (value, timeZone) =>
  new Date(value).toLocaleDateString('sv-SE', { timeZone });

export function financeError(error) {
  return error.response?.data?.message ||
    (error.isAxiosError ? 'Cannot reach the accounting service. Please retry.' : error.message);
}

async function get(path, params, signal) {
  const response = await apiClient.get(base + path, { params, signal });
  return response.data.data;
}

export function dashboard(range, [from, to], signal) {
  return get('dashboard', range === 'Custom' ? { range, from, to } : { range }, signal);
}

// The workspace filters, sorts and exports the entire set, not just the first API page.
async function records(path, signal) {
  const rows = [];
  for (let page = 1; ; page++) {
    const result = await get(path, { page, limit: 100 }, signal);
    rows.push(...result.items);
    if (page >= result.pagination.totalPages) return rows;
  }
}

async function notifications(signal) {
  const rows = [];
  let after;
  do {
    const { data } = await apiClient.get('/notifications', { params: { limit: 100, after }, signal });
    rows.push(...data.data.items);
    after = data.data.nextAfter;
  } while (after);
  return rows;
}

export async function loadFinance(signal) {
  const [overview, invoices, payments, expenses, alerts] = await Promise.all([
    dashboard('This month', [], signal), records('invoices', signal),
    records('payments', signal), records('expenses', signal), notifications(signal),
  ]);
  const byId = new Map(invoices.map((x) => [x.id, x.invoice_number]));
  const students = new Map(invoices.map((x) => [x.learner_id, x.learner_name]));
  const vehicles = new Map(overview.vehicle_usage.map((x) => [x.id, x.name]));
  for (const x of expenses) if (x.vehicle_id) vehicles.set(x.vehicle_id, x.vehicle_name);
  const local = (value) => localDate(value, overview.range.timezone);
  return {
    ...Object.fromEntries(Object.keys(fields).map((k) => [k, []])),
    overview,
    Settings: [{ name: 'FirstGear 360', methods: 'Cash|UPI|Card', channels: 'In-app' }],
    Learners: Array.from(students, ([id, name]) => ({ id, name: name + ' (#' + id + ')' })),
    Vehicles: Array.from(vehicles, ([id, name]) => ({ id, name })),
    Invoices: invoices.map((x) => ({
      id: x.invoice_number, dbId: x.id, learnerId: x.learner_id, learner: x.learner_name,
      date: date(x.issued_on), due: date(x.due_on), description: x.course_name || x.invoice_type,
      service: x.school_charges_amount, government: x.government_fee_amount,
      tax: x.tax_amount, total: x.total_amount, paid: x.paid_amount,
      balance: x.outstanding_amount, status: x.status_label,
    })),
    Payments: payments.map((x) => ({
      id: x.id, invoice: x.invoice_number || byId.get(x.invoice_id), learner: x.learner_name,
      amount: x.amount, date: local(x.paid_at), method: x.payment_method_label,
      reference: x.payment_reference, notes: x.notes, status: x.status,
    })),
    Expenses: expenses.map((x) => ({
      id: x.id, category: x.category_label, date: date(x.expense_date), amount: x.amount,
      ...(x.litres != null ? { litres: x.litres } : {}),
      vehicle: x.vehicle_name || '', notes: x.description, status: x.status,
    })),
    Notifications: alerts.map((x) => ({
      id: String(x.id), message: x.message, date: local(x.created_at),
      status: x.read_at ? 'Read' : 'Unread',
      related: { invoice: 'Invoices', payment: 'Payments' }[x.entity_type],
      record: x.entity_type === 'invoice' ? byId.get(String(x.entity_id)) : String(x.entity_id),
    })),
  };
}

export const invoiceDetails = (id, signal) => get('invoices/' + id, {}, signal);
export const markRead = (id) => apiClient.post('/notifications/' + id + '/read', {});

export async function saveFinance(k, row, data, requestId) {
  const options = { headers: { 'Idempotency-Key': requestId } };
  if (k === 'Payments') {
    const invoice = data.Invoices.find((x) => x.id === row.invoice);
    if (!invoice) throw Error('Select an outstanding invoice.');
    const { data: result } = await apiClient.post(base + 'payments', {
      invoice_id: invoice.dbId, amount: String(row.amount),
      payment_method: row.method.toLowerCase(), payment_reference: row.reference || undefined,
      paid_at: row.date + 'T00:00:00+05:30', notes: row.notes || undefined,
    }, options);
    return result.data.id;
  }
  if (k === 'Expenses') {
    const payload = {
      category: row.category, amount: String(row.amount), expense_date: row.date,
      description: row.notes || row.category,
      litres: row.category === 'Fuel' ? String(row.litres) : (row.id ? null : undefined),
      vehicle_id: data.Vehicles.find((v) => v.name === row.vehicle)?.id || (row.id ? null : undefined),
    };
    const result = row.id
      ? await apiClient.patch(base + 'expenses/' + row.id, payload)
      : await apiClient.post(base + 'expenses', payload, options);
    return result.data.data.id;
  }
  if (k !== 'Invoices') throw Error('Unsupported accounting operation.');
  const status = { Draft: 'draft', Cancelled: 'cancelled', Unpaid: 'issued' }[row.status];
  if (row.dbId) {
    const original = data.Invoices.find((x) => x.dbId === row.dbId);
    if (row.status === original.status && row.due === original.due) return row.id;
    await apiClient.patch(base + 'invoices/' + row.dbId, {
      status, due_on: original.status === 'Draft' ? row.due || null : undefined,
    });
    return row.id;
  }
  const learner = data.Learners.find((x) => x.name === row.learner);
  const lines = [{
    description: row.description, charge_type: 'other', quantity: String(row.quantity),
    unit_price: String(row.price), tax_rate: String(row.gst || 0),
  }];
  if (Number(row.government)) lines.push({
    description: 'Government fee', charge_type: 'government_fee',
    quantity: '1', unit_price: String(row.government),
  });
  const number = 'INV-' + requestId;
  const result = await apiClient.post(base + 'invoices', {
    learner_id: learner?.id || row.learner, invoice_number: number,
    invoice_type: 'other', issued_on: row.date, due_on: row.due, lines,
  }, options);
  if (status !== 'draft') {
    try {
      await apiClient.patch(base + 'invoices/' + result.data.data.id, { status });
    } catch (error) {
      const partial = Error('Draft saved. Open it to retry the status change. ' + financeError(error));
      partial.draftSaved = true;
      throw partial;
    }
  }
  return number;
}
