import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

test('Accountant workspace uses API pages, preserves balances and never falls back to demo data', async (t) => {
  const vite = await createServer({
    configFile: false, server: { middlewareMode: true, hmr: false }, optimizeDeps: { noDiscovery: true },
  });
  t.after(() => vite.close());
  const { apiClient } = await vite.ssrLoadModule('/src/api/axios.js');
  const { loadFinance, saveFinance } = await vite.ssrLoadModule('/src/api/accountant.js');
  const calls = [];
  apiClient.defaults.adapter = async (config) => {
    const { url, params, method } = config;
    calls.push(config);
    let data;
    if (method !== 'get') data = { id: '42' };
    else if (url.endsWith('/dashboard')) {
      data = { range: { timezone: 'Asia/Kolkata' }, vehicle_usage: [] };
    } else if (url === '/notifications') {
      data = { items: [], nextAfter: params.after ? null : '12' };
    } else if (url.endsWith('/invoices')) {
      data = { items: [{
        id: String(params.page), invoice_number: 'INV-' + params.page,
        learner_id: '8', learner_name: 'Test learner', outstanding_amount: '250.45',
        status_label: 'Partially Paid', issued_on: '2026-12-01T00:00:00Z',
      }], pagination: { totalPages: 2 } };
    } else data = { items: [], pagination: { totalPages: 1 } };
    return { data: { data }, config, status: 200 };
  };
  const data = await loadFinance();
  assert.deepEqual(data.Invoices.map((x) => x.id), ['INV-1', 'INV-2']);
  assert.equal(data.Invoices[1].balance, '250.45');
  assert.equal(calls.filter((x) => x.url === '/notifications').length, 2);
  assert.equal(data.Expenses.length, 0);
  assert.ok(calls.some((c) => c.url.endsWith('/api/accountant/dashboard')));
  await saveFinance('Payments', {
    invoice: 'INV-2', method: 'UPI', date: '2026-12-10', amount: '250.45',
  }, data, 'test-payment');
  assert.equal(JSON.parse(calls.at(-1).data).invoice_id, '2');
  assert.equal(calls.at(-1).headers['Idempotency-Key'], 'test-payment');
  await saveFinance('Invoices', {
    learner: data.Learners[0].name, description: 'Test', quantity: 1, price: 500,
    date: '2026-12-01', due: '2026-12-31', status: 'Unpaid',
  }, data, 'test-invoice');
  assert.equal(JSON.parse(calls.at(-2).data).learner_id, '8');
  assert.equal(calls.at(-1).method, 'patch');
  assert.equal(JSON.parse(calls.at(-1).data).status, 'issued');
  await saveFinance('Expenses', {
    amount: 50, category: 'Office expenses', date: '2026-12-01',
  }, data, 'test-expense');
  assert.equal(JSON.parse(calls.at(-1).data).amount, '50');
  const fuel = { amount: '4.00', category: 'Fuel', vehicle: 'Scooter 4',
    date: '2026-12-20', litres: '1.25' };
  data.Vehicles = [{ id: '4', name: fuel.vehicle }];
  await saveFinance('Expenses', fuel, data, 'fuel-create');
  assert.equal(JSON.parse(calls.at(-1).data).litres, '1.25');
  assert.equal(JSON.parse(calls.at(-1).data).vehicle_id, '4');
  await saveFinance('Expenses', { ...fuel, id: '42', litres: '2.50' }, data, 'fuel-edit');
  assert.equal(calls.at(-1).method, 'patch');
  assert.equal(JSON.parse(calls.at(-1).data).litres, '2.50');
  await saveFinance('Expenses', { ...fuel, id: '42', category: 'Insurance' }, data, 'fuel-switch');
  assert.equal(JSON.parse(calls.at(-1).data).litres, null);
  apiClient.defaults.adapter = async () => { throw Error('offline'); };
  await assert.rejects(loadFinance(), /offline/);
});
