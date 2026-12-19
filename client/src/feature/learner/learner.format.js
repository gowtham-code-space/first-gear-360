export const humanize = (value) => typeof value === 'string'
  ? value.replaceAll('_', ' ').replace(/^./, (letter) => letter.toUpperCase())
  : '—';

export function dateLabel(value) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(value));
}

export function dateTimeLabel(value, timezone) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: timezone }).format(new Date(value));
}

export function amountLabel(value, currency = 'INR') {
  return value == null ? '—' : new Intl.NumberFormat('en-IN', { style: 'currency', currency }).format(Number(value));
}

export function schoolDate(value, timezone) {
  if (!value) return '';
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date(value));
}

export function schoolTime(value, timezone) {
  if (!value) return '';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(new Date(value));
}

export function groupQuestions(rows) {
  const questions = new Map();
  for (const row of rows) {
    if (!questions.has(row.question_id)) {
      questions.set(row.question_id, { id: row.question_id, text: row.question_text, options: [] });
    }
    questions.get(row.question_id).options.push({ id: row.option_id, text: row.option_text });
  }
  return [...questions.values()];
}
