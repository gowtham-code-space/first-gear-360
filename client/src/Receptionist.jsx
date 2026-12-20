import { useState } from 'react';
import { OwnerForm, readable } from './feature/owner/OwnerForm';
import { ownerCreate, ownerPaymentAction, ownerRowActions, ownerDocumentActions } from './feature/owner/owner.actions';
import { downloadOwnerFile, ownerError } from './feature/owner/owner.api';
import { display, heading, Badge } from './RecordTable';
import { money } from './model';

const ref = (name,label,resource,filter) => ({name,label,resource,filter});
const choice = (name,label,choices) => ({name,label,choices});
const optional = (name,label,type='text') => ({name,label,type,optional:true,nullable:true});
const enquiry = [
  {name:'full_name',label:'Full name'}, {name:'phone',label:'Phone'}, optional('email','Email','email'),
  choice('source','Source',['phone','whatsapp','walk_in','online']),
  {...ref('interested_course_id','Course','Courses'),optional:true,nullable:true},
  {...ref('assigned_staff_id','Receptionist','Staff'),optional:true,nullable:true},
  optional('preferred_time','Preferred time','time'), optional('pickup_location','Pickup location'),
  optional('next_followup_at','Follow up','datetime-local'),
  {name:'has_learner_licence',label:'Has learner licence',type:'checkbox'},
];
const slot = [
  ref('instructor_id','Instructor','Instructors',x=>x.status==='active'),
  {...ref('vehicle_id','Vehicle','Vehicles',x=>['available','assigned'].includes(x.status)),optional:true},
  {name:'starts_at',label:'Start (local time)',type:'datetime-local'},
  optional('ends_at','End (local time)','datetime-local'), optional('pickup_location','Pickup location'),
  {name:'prefers_woman_instructor',label:'Prefers a woman instructor',type:'checkbox'},
];
const book = {
  title:'Book lesson',path:'/lessons',fields:[
    ref('enrollment_id','Enrolment','Enrollments',x=>x.status==='active'),
    choice('lesson_type','Lesson type',['practical','extra','refresher','theory','simulator']),...slot,
  ],
};
const enroll = {...ownerCreate.Enrollments,fields:[...ownerCreate.Enrollments.fields,
  {...ref('enquiry_id','Original enquiry','Enquiries',x=>!['enrolled','not_interested'].includes(x.status)),optional:true},
]};
const create = {
  Enquiries:{title:'New enquiry',path:'/enquiries',fields:enquiry},
  Learners:ownerCreate.Learners, Lessons:book, Licences:ownerCreate.Licences,
  RTO:ownerCreate.RTO, Invoices:ownerCreate.Invoices, Payments:ownerPaymentAction(),
};

export function receptionActions(k,x,raw) {
  if (k==='Vehicles') return [];
  if (k==='Enquiries') {
    const statuses=['new','contacted','interested','not_interested'];
    return [
      {title:'Edit enquiry',method:'patch',path:'/enquiries/'+x.id,fields:[
        ...enquiry,...(statuses.includes(x.status)?[choice('status','Status',statuses)]:[]),
      ]},
      {title:'Add note',path:'/enquiries/'+x.id+'/notes',fields:[{name:'note',label:'Follow-up note',type:'textarea'}]},
      ...(!['enrolled','not_interested'].includes(x.status)?[
        {title:'Schedule trial',path:'/lessons',fields:slot,body:v=>({...v,enquiry_id:x.id,lesson_type:'trial'})},
        {...ownerCreate.Learners,defaults:{full_name:x.full_name,phone:x.phone,email:x.email,pickup_location:x.pickup_location}},
        {...enroll,defaults:{enquiry_id:x.id,course_id:x.interested_course_id,learner_id:x.learner_id}},
      ]:[]),
    ];
  }
  if (k==='Lessons') {
    if (x.lesson_type==='rto') return [];
    const path='/lessons/'+x.id;
    const commands = {
      scheduled:['confirm','start','no_show','cancel'],confirmed:['start','no_show','cancel'],
      in_progress:['complete'],needs_reschedule:['cancel'],
    };
    const actions=(commands[x.status] || []).map(action=>({
      title:readable(action),path:path+'/status',fields:action==='cancel'?[optional('reason','Reason')]:[],
      body:v=>({...v,action}),
    }));
    if (['scheduled','confirmed','needs_reschedule'].includes(x.status)) {
      actions.push({title:'Reschedule',path:path+'/reschedule',fields:slot,defaults:x});
    }
    return actions;
  }
  const actions=ownerRowActions(k,x,raw).filter(a=>!a.fields.some(f=>f.resource==='Users'));
  if (k==='Learners') actions.push({...enroll,defaults:{learner_id:x.id}});
  return actions;
}

export function ReceptionistRecord({modal,data,show,close,onSaved}) {
  const {k,row}=modal;
  const raw=data.raw;
  const record=raw[k].find(x=>x.id===row.id);
  const [action,choose]=useState(modal.edit?create[k]:null);
  const [error,fail]=useState('');
  if (action) return <>
    <h3>{action.title}</h3>
    <OwnerForm action={action} data={raw}
      defaults={action.defaults || (action.method==='patch'?record:{})}
      close={()=>record?choose(null):close()} onSaved={()=>{ choose(null); onSaved(k,row.id); }} />
  </>;
  if (!record) return <p role="alert">This record is no longer available.</p>;
  const buttons = actions => actions.map(a=><button key={a.title} onClick={()=>choose(a)}>{a.title}</button>);
  const documents = raw.LearnerDocuments.filter(x=>x.learner_id===row.id);
  return <>
    <dl>
      {Object.entries(row).filter(([key])=>key!=='vehicleId').map(([key,value])=>(
        <div key={key}><dt>{heading(k,key)}</dt><dd>{key==='status'?<Badge value={value}/>:display(key,value)}</dd></div>
      ))}
    </dl>
    <div className="tools">{buttons(receptionActions(k,record,raw))}</div>
    {k==='Enquiries' && raw.Notes.filter(x=>x.enquiry_id===row.id).map(x=><p key={x.id}>{x.note}</p>)}
    {k==='Learners' && <>
      <h3>Enrolments</h3>
      {raw.Enrollments.filter(e=>e.learner_id===row.id).map(e=>{
        const credits=raw.Credits.find(x=>x.enrollment_id===e.id);
        return <article key={e.id}>
          <strong>{e.enrollment_code} / {raw.Courses.find(x=>x.id===e.course_id)?.name}</strong> <Badge value={readable(e.status)}/>
          {credits && <p>{credits.remaining_credits} credits remaining / {credits.available_credits} available</p>}
          <div className="tools">
            {buttons(ownerRowActions('Enrollments',e,raw))}
            {e.status==='active' && <button onClick={()=>choose({...book,defaults:{enrollment_id:e.id}})}>Book lesson</button>}
            <button onClick={()=>choose({...ownerCreate.Invoices,defaults:{learner_id:row.id,enrollment_id:e.id}})}>New invoice</button>
          </div>
        </article>;
      })}
      <h3>Documents</h3>
      {!documents.length && <p>No documents uploaded.</p>}
      {documents.map(x=><article key={x.id}>
        <strong>{readable(x.document_type)} / {x.file_name}</strong> <Badge value={readable(x.status)}/>
        <div className="tools">
          <button onClick={()=>downloadOwnerFile('/learner-documents/'+x.id+'/file',x.file_name).catch(e=>fail(ownerError(e)))}>Download</button>
          {buttons(ownerDocumentActions.LearnerDocuments(x))}
        </div>
      </article>)}
      <h3>Related records</h3>
      {['Lessons','Invoices','Licences','Feedback'].map(type=>
        raw[type].filter(x=>x.learner_id===row.id).map(x=>{
          const item=data[type].find(y=>y.id===x.id);
          return <button key={type+x.id} onClick={()=>show(type,item)}>{type} / {item.reference || item.date} / {item.status}</button>;
        }))}
    </>}
    {k==='Vehicles' && raw.Reports.filter(x=>x.vehicle_id===row.id).map(x=>
      <p key={x.id}>{x.issue_description} / {x.full_name} / {readable(x.status)}</p>)}
    {k==='Invoices' && <>
      <h3>Invoice lines</h3>
      {raw.Lines.filter(x=>x.invoice_id===row.id).map(x=><p key={x.id}>{x.description} / {x.quantity} x {money(x.unit_price)} / GST {money(x.tax_amount)}</p>)}
      <h3>Payments</h3>
      {raw.Payments.filter(x=>x.invoice_id===row.id).map(x=><p key={x.id}>{readable(x.payment_method)} / {money(x.amount)} / {readable(x.status)}</p>)}
    </>}
    {error && <p role="alert">{error}</p>}
    <footer><button onClick={()=>window.print()}>Print</button></footer>
  </>;
}
