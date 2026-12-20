import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

test('Receptionist maps real lesson times and balances and submits the correct record IDs', async t => {
  const vite = await createServer({configFile:false,server:{middlewareMode:true,hmr:false},optimizeDeps:{noDiscovery:true}});
  t.after(()=>vite.close());
  const {receptionistData}=await vite.ssrLoadModule('/src/api/receptionist.js');
  const {receptionActions}=await vite.ssrLoadModule('/src/Receptionist.jsx');
  const raw={
    school:{timezone:'Asia/Kolkata'}, Staff:[],Reports:[],Licences:[],RTO:[],Feedback:[],Notifications:[],
    Enquiries:[{id:'9',full_name:'Trial learner',status:'new'}],Learners:[],Courses:[],Enrollments:[],Instructors:[],
    Vehicles:[{id:'2',name:'Car',status:'available'}],
    Lessons:[{id:'13',enquiry_id:'9',vehicle_id:'2',starts_at:'2026-12-01T04:00:00Z',ends_at:'2026-12-01T05:15:00Z',status:'scheduled'}],
    Invoices:[{id:'3',invoice_number:'INV-3',status:'issued',outstanding_amount:'32.00',payment_status:'unpaid'}],
    Payments:[{id:'7',invoice_id:'3',amount:'10.00'}],
  };
  const data=receptionistData(raw);
  assert.equal(data.Lessons[0].learner,'Trial learner');
  assert.equal(data.Lessons[0].end,'10:45');
  assert.equal(data.Invoices[0].balance,'32.00');
  assert.equal(data.Payments[0].invoice,'INV-3');
  const trial=receptionActions('Enquiries',raw.Enquiries[0],raw).find(x=>x.title==='Schedule trial');
  assert.deepEqual(trial.body({vehicle_id:'2'}),{vehicle_id:'2',lesson_type:'trial',enquiry_id:'9'});
  assert.deepEqual(receptionActions('Vehicles',raw.Vehicles[0],raw),[]);
  assert.equal(receptionActions('Learners',{id:'1'},raw).some(a=>a.path.endsWith('/account')),false);
});
