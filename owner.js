import {watchForUpdates} from './update.js';
import {supabase,$,explain,h,when,note,title,field,select,button,rows,changed,show,message,sheet,passwordSheet,wireAuthHelpers,sessionButtons,accountsPanel} from './common.js';
import {assistantTab} from './assistant.js';
import {reposTab} from './repos.js';
import {uploadTab} from './upload.js';
import {updatesTab,healthTab,reportsTab} from './power.js';
import {backupTab} from './backup.js';
let me=null;
const names=async t=>Object.fromEntries((await rows(supabase.from(t).select('id,name'))).map(x=>[x.id,x.name]));

/* a form in a pop-up: fields = [key,label,value,type,options] */
function editor(heading,fields,save){
  const inputs={},msg=h('div');
  const s=sheet(h('h2',{textContent:heading}),fields.map(([k,label,value,type,list])=>{
    let i;if(type==='select')i=select(list,value??'','—');else if(type==='check'){i=h('input',{type:'checkbox',checked:!!value});i.style.width='24px'}else if(type==='area')i=h('textarea',{value:value??'',rows:3});else i=h('input',{type:type||'text',value:value??''});
    inputs[k]=[i,type];return field(label,i);
  }),msg,button('Save',async()=>{
    const out={};for(const [k,[i,type]] of Object.entries(inputs))out[k]=type==='check'?i.checked:type==='number'||type==='level'?(i.value===''?null:Number(i.value)):i.value.trim()||null;
    try{await save(out);s.close()}catch(e){msg.replaceChildren(note(explain(e),'error'))}
  }),button('Cancel',async()=>s.close(),'secondary'));
  return inputs;
}

async function overview(area){
  const count=async(t,f)=>{let q=supabase.from(t).select('*',{count:'exact',head:true});if(f)q=f(q);const {count:n,error}=await q;if(error)throw error;return n};
  const items=await Promise.all([['Students',count('profiles',q=>q.eq('role','student'))],['Lecturers',count('profiles',q=>q.eq('role','lecturer'))],['Admins',count('profiles',q=>q.eq('role','admin'))],['Waiting',count('profiles',q=>q.eq('status','pending'))],['Sessions',count('attendance_sessions')],['Attendance marks',count('attendance_records')]].map(async([k,v])=>[k,await v]));
  area.append(h('div',{className:'stats'},items.map(([k,v])=>h('div',{className:'row'},h('b',{textContent:v}),h('small',{textContent:k})))));
}

async function accounts(area){
  await accountsPanel(area,me,(u,reload)=>[
    button('Edit',async()=>{
      const [facs,deps]=await Promise.all([rows(supabase.from('faculties').select('id,name').eq('university_id',u.university_id).order('name')),rows(supabase.from('departments').select('id,name,faculty_id').order('name'))]);
      const extra=u.role==='student'?[['matric_number','Matric / Reg number',u.matric_number],['level','Level',u.level,'level'],['academic_session','Academic session',u.academic_session]]:[['staff_id','Staff ID',u.staff_id],['phone','Phone',u.phone]];
      const inputs=editor('Edit account',[['full_name','Full name',u.full_name],...extra,['faculty_id','Faculty',u.faculty_id,'select',facs],['department_id','Department',u.department_id,'select',deps.filter(d=>d.faculty_id===u.faculty_id)]],
        async v=>{await changed(supabase.from('profiles').update({...v,full_name:v.full_name||'',updated_at:new Date().toISOString()}).eq('id',u.id));await reload()});
      const f=inputs.faculty_id[0],d=inputs.department_id[0];
      f.onchange=()=>d.replaceChildren(h('option',{value:'',textContent:'—'}),...deps.filter(x=>x.faculty_id===f.value).map(x=>h('option',{value:x.id,textContent:x.name})));
    },'secondary'),
    button(u.role==='admin'?'Remove admin':'Make admin',async()=>{
      const role=u.role==='admin'?(u.staff_id?'lecturer':'student'):'admin';
      if(!confirm((role==='admin'?'Make ':'Remove admin rights from ')+u.full_name+'?'))return;
      await rows(supabase.rpc('set_account_role',{p_profile_id:u.id,p_role:role}));await reload();
    },'secondary'),
    button('Send password reset',async()=>{const {error}=await supabase.auth.resetPasswordForEmail(u.email);if(error)throw error;alert('Reset email sent to '+u.email)},'secondary'),
    button('Delete',async()=>{
      if(prompt('This permanently deletes '+u.full_name+' and their attendance. Type DELETE to confirm.')!=='DELETE')return;
      await rows(supabase.rpc('delete_account',{p_profile_id:u.id}));await reload();
    },'danger')
  ]);
}

/* universities › faculties › departments › courses */
async function structure(area){
  const path=[],box=h('div');area.append(box);
  const levels=[
    {table:'universities',label:'university',plural:'Universities',fields:r=>[['name','Name',r.name],['code','Short code',r.code],['active','Active',r.active??true,'check']]},
    {table:'faculties',label:'faculty',plural:'Faculties',parent:'university_id',fields:r=>[['name','Name',r.name],['active','Active',r.active??true,'check']]},
    {table:'departments',label:'department',plural:'Departments',parent:'faculty_id',fields:r=>[['name','Name',r.name],['active','Active',r.active??true,'check']]},
    {table:'courses',label:'course',plural:'Courses',parent:'department_id',fields:r=>[['code','Course code',r.code],['title','Course title',r.title],['level','Level',r.level??100,'level'],['unit','Units',r.unit??0,'number'],['active','Active',r.active??true,'check']]}
  ];
  async function load(){
    const L=levels[path.length];let q=supabase.from(L.table).select('*').order(L.table==='courses'?'code':'name');
    if(L.parent)q=q.eq(L.parent,path.at(-1).id);
    const list=await rows(q);
    box.replaceChildren(title(L.plural+(path.length?' in '+path.at(-1).name:'')),
      path.length?button('← Back',async()=>{path.pop();await load()},'secondary'):'',
      h('div',{className:'btns'},button('Add '+L.label,async()=>editor('Add '+L.label,L.fields({}),async v=>{await changed(supabase.from(L.table).insert(L.parent?{...v,[L.parent]:path.at(-1).id}:v));await load()}))),
      ...list.map(r=>h('div',{className:'row'},h('b',{textContent:r.name||r.code+' · '+r.title}),h('small',{textContent:(r.active?'Active':'Turned off')+(r.level?' · '+r.level+' Level':'')}),
        h('div',{className:'btns'},
          path.length<3?button('Open',async()=>{path.push(r);await load()},'secondary'):null,
          button('Edit',async()=>editor('Edit '+L.label,L.fields(r),async v=>{await changed(supabase.from(L.table).update(v).eq('id',r.id));await load()}),'secondary'),
          button('Delete',async()=>{if(!confirm('Delete this '+L.label+' and everything empty inside it?'))return;await changed(supabase.from(L.table).delete().eq('id',r.id));await load()},'danger')))));
  }
  await load();
}

async function sessions(area){
  const list=h('div');area.append(list);
  async function load(){
    const [all,people]=await Promise.all([rows(supabase.from('attendance_sessions').select('*').order('starts_at',{ascending:false}).limit(100)),rows(supabase.from('profiles').select('id,full_name'))]);
    const who=Object.fromEntries(people.map(p=>[p.id,p.full_name]));
    list.replaceChildren(...(all.length?all.map(s=>{
      const roll=h('div'),open=s.is_open&&new Date(s.expires_at)>new Date(),upd=async v=>{await changed(supabase.from('attendance_sessions').update(v).eq('id',s.id));await load()};
      return h('div',{className:'row'},h('b',{textContent:s.course_code+' · '+s.course_title}),h('small',{textContent:who[s.lecturer_id]+' · '+when(s.starts_at)+(open?' · OPEN, PIN '+s.pin:'')}),
        h('div',{className:'btns'},sessionButtons(s,who[s.lecturer_id],roll),
          button('Edit',async()=>editor('Edit session',[['course_code','Course code',s.course_code],['course_title','Course title',s.course_title]],upd),'secondary'),
          open?button('Close',()=>upd({is_open:false}),'secondary'):null,
          button('Delete',async()=>{if(!confirm('Delete this session and its attendance?'))return;await changed(supabase.from('attendance_sessions').delete().eq('id',s.id));await load()},'danger')),roll);
    }):[note('No sessions yet.')]));
  }
  await load();
}

async function settingsTab(area){
  const [s]=await rows(supabase.from('app_settings').select('*'));
  area.append(note('These apply to the whole app.'),button('Edit settings',async()=>editor('Settings',[
    ['registration_open','Registration open',s.registration_open,'check'],['announcement','Announcement on the front page',s.announcement,'area'],['current_session','Current academic session',s.current_session],
    ['precise_radius','Default precise range (10–200 m)',s.precise_radius,'number'],['wide_radius','Neighbourhood range (100–1000 m)',s.wide_radius,'number'],['min_percent','Required attendance %',s.min_percent,'number']
  ],async v=>{await changed(supabase.from('app_settings').update({...v,announcement:v.announcement||''}).eq('id',1));await open('Settings')})),
  h('table',{className:'profile-table'},[['Registration',s.registration_open?'Open':'Closed'],['Announcement',s.announcement||'—'],['Session',s.current_session],['Precise range',s.precise_radius+' m'],['Neighbourhood range',s.wide_radius+' m'],['Required attendance',s.min_percent+'%']].map(([k,v])=>h('tr',{},h('th',{textContent:k}),h('td',{textContent:v})))),
  button('Change my password',async()=>passwordSheet(),'secondary'));
}

async function historyTab(area){
  const [list,people]=await Promise.all([rows(supabase.from('change_history').select('*').order('created_at',{ascending:false}).limit(100)),rows(supabase.from('profiles').select('id,full_name,email'))]);
  const who=Object.fromEntries(people.map(p=>[p.id,p.full_name||p.email]));
  area.append(...(list.length?list.map(x=>{
    const n=x.new_data||{},o=x.old_data||{},diff=x.action==='UPDATE'?Object.keys(n).filter(k=>k!=='updated_at'&&JSON.stringify(n[k])!==JSON.stringify(o[k])).map(k=>k+': '+o[k]+' → '+n[k]).join('; '):'';
    const subject=n.full_name||o.full_name||n.name||o.name||n.course_code||o.course_code||who[n.student_id||o.student_id]||'';
    return h('div',{className:'row'},h('b',{textContent:x.action+' · '+x.table_name+(subject?' · '+subject:'')}),diff?h('small',{textContent:diff}):null,h('small',{textContent:(who[x.actor_id]||'Unknown')+', '+when(x.created_at)}));
  }):[note('No changes recorded yet.')]));
}

const TABS={Assistant:assistantTab,Overview:overview,Accounts:accounts,Structure:structure,Sessions:sessions,Settings:settingsTab,History:historyTab,Repositories:reposTab,Upload:uploadTab,Updates:updatesTab,Reports:reportsTab,Health:healthTab,Backup:backupTab};
async function open(name){
  const area=h('div'),bar=h('div',{className:'tabs'},Object.keys(TABS).map(t=>button(t,()=>open(t),t===name?'primary':'secondary')));
  $('#dashContent').replaceChildren(bar,area);
  try{await TABS[name](area)}catch(e){area.append(note(explain(e),'error'))}
}
async function enter(id){
  const {data,error}=await supabase.from('profiles').select('*').eq('id',id).single();if(error)throw error;
  if(data.role!=='owner'){await supabase.auth.signOut();throw new Error('[ACC-06] Owner access only.')}
  me=data;$('#dashTitle').textContent='GOD CONTROL';$('#dashSub').textContent=me.full_name||me.email;show('dashboard');await open('Overview');
}
$('#loginForm').onsubmit=async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;const d=Object.fromEntries(new FormData(e.target).entries());try{const {data,error}=await supabase.auth.signInWithPassword({email:d.email.trim(),password:d.password});if(error)throw error;await enter(data.user.id)}catch(err){message('#loginMsg',explain(err),'error')}finally{b.disabled=false}};
$('#logout').onclick=async()=>{await supabase.auth.signOut();me=null;$('#dashContent').replaceChildren();show('login')};
wireAuthHelpers();
const {data:{session}}=await supabase.auth.getSession();if(session){try{await enter(session.user.id)}catch(e){console.warn(e)}}
watchForUpdates();
