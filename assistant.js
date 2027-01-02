import {supabase,explain,h,note,title,field,button,rows,changed,getLocation,when} from './common.js';

const words=s=>String(s||'').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
const matches=(value,query)=>words(query).length>0&&words(query).every(w=>words(value).join(' ').includes(w));
const accounts=()=>rows(supabase.from('profiles').select('*').order('created_at',{ascending:false}));
function one(list,query,what){
  const found=list.filter(x=>matches(x.full_name||x.name,query));
  if(!found.length)throw new Error('[AI-10] No '+what+' matches "'+query+'".');
  if(found.length>1)throw new Error('[AI-11] More than one '+what+' matches "'+query+'": '+found.map(x=>x.full_name||x.name).join(', ')+'. Use the full name.');
  return found[0];
}
const person=async(name,filter=()=>true)=>one((await accounts()).filter(p=>p.role!=='owner'&&filter(p)),name,'account');
const who=p=>p.full_name+' ('+p.role+', '+(p.matric_number||p.staff_id||p.email)+')';
const setStatus=(p,status)=>changed(supabase.from('profiles').update({status}).eq('id',p.id));
async function approve(p){
  const [req]=await rows(supabase.from('identity_verification_requests').select('id').eq('user_id',p.id).eq('status','pending_review'));
  if(req)await rows(supabase.rpc('review_identity_verification_request',{p_request_id:req.id,p_decision:'approve',p_reason:'Approved by owner through the assistant'}));
  else await setStatus(p,'approved');
}

/* general lookup and editing; runs with the owner's own database permissions */
const EDIT=['app_settings','universities','faculties','departments','courses','attendance_sessions','profiles','lecturer_courses','student_courses','problem_reports','announcements','timetable'];
const READ=[...EDIT,'attendance_records','attendance_attempts','change_history','admin_action_log','identity_verification_requests'];
const value=v=>v==='null'?null:v;
function filtered(table,match=[]){
  let q=supabase.from(table).select('*');
  for(const m of match){
    if(m.contains)q=q.ilike(m.column,'%'+m.value+'%');
    else q=value(m.value)===null?q.is(m.column,null):q.eq(m.column,m.value);
  }
  return q;
}
const HIDE=['pin','old_data','new_data','scan_checks','scan_profile'];
const line=r=>Object.entries(r).filter(([k,v])=>v!==null&&k!=='id'&&!k.endsWith('_id')&&!HIDE.includes(k)).map(([k,v])=>k+': '+String(v).slice(0,80)).join(' · ');
const fields=list=>Object.fromEntries((list||[]).map(x=>[x.column,value(x.value)]));

/* each action returns either {show:[lines]} (read only) or {ask:'what will happen', run} (needs confirmation) */
const ACTIONS={
  async read_data(a){if(!READ.includes(a.table))throw new Error('[AI-13] I cannot read that table.');
    const l=await rows(filtered(a.table,a.match).limit(30));return {show:l.length?[l.length+(l.length===30?' shown (there may be more)':' found'),...l.map(line)]:['Nothing found.']}},
  async change_data(a){const {table,operation}=a,v=fields(a.values);
    if(!EDIT.includes(table)||!['insert','update','delete'].includes(operation))throw new Error('[AI-14] That change is not allowed.');
    if(table==='profiles'&&(operation!=='update'||'role' in v||'id' in v))throw new Error('[AI-15] Use the Accounts tab for that.');
    if(operation!=='delete'&&!Object.keys(v).length)throw new Error('[AI-16] Say what the new values are.');
    const text=Object.entries(v).map(([k,x])=>k+' = '+x).join(', ');
    if(operation==='insert')return {ask:'Add to '+table+': '+text,run:()=>changed(supabase.from(table).insert(v))};
    if(!a.match?.length&&table!=='app_settings')throw new Error('[AI-17] Say which record to change.');
    const found=await rows(filtered(table,a.match).limit(21));
    if(!found.length)return {show:['Nothing matches.']};
    if(found.length>20)throw new Error('[AI-18] More than 20 records match. Be more specific.');
    const ids=found.map(r=>r.id),q=()=>supabase.from(table);
    return {ask:(operation==='delete'?'DELETE ':'Change ('+text+') on ')+found.length+' in '+table+': '+found.map(line).join(' | '),
      run:()=>changed((operation==='delete'?q().delete():q().update(v)).in('id',ids))}},
  async stats(){const p=await accounts(),s=await rows(supabase.from('attendance_sessions').select('id'));const n=f=>p.filter(f).length;
    return {show:['Students: '+n(x=>x.role==='student'),'Lecturers: '+n(x=>x.role==='lecturer'),'Admins: '+n(x=>x.role==='admin'),'Waiting for approval: '+n(x=>x.status==='pending'),'Sessions: '+s.length]}},
  async list_accounts(a){const l=(await accounts()).filter(p=>(!a.role||p.role===a.role)&&(!a.status||p.status===a.status)&&(!a.name||matches(p.full_name,a.name)));
    return {show:l.length?[l.length+' found',...l.map(p=>who(p)+' · '+p.status)]:['No accounts found.']}},
  async approve_accounts(a){
    if(a.which==='named'){const p=await person(a.name,x=>x.status==='pending');return {ask:'Approve '+who(p),run:()=>approve(p)}}
    let l=(await accounts()).filter(p=>p.status==='pending'&&(!a.role||p.role===a.role));
    if(a.which!=='all')l=l.slice(0,1);
    if(!l.length)return {show:['Nothing is waiting for approval.']};
    return {ask:'Approve '+l.length+': '+l.map(who).join('; '),run:async()=>{for(const p of l)await approve(p)}}},
  async reject_account(a){const p=await person(a.name,x=>x.status==='pending');return {ask:'Reject '+who(p),run:async()=>{
    const [req]=await rows(supabase.from('identity_verification_requests').select('id').eq('user_id',p.id).eq('status','pending_review'));
    if(req)await rows(supabase.rpc('review_identity_verification_request',{p_request_id:req.id,p_decision:'reject',p_reason:(a.reason||'')+' (rejected by owner)'}));else await setStatus(p,'rejected')}}},
  async suspend_account(a){const p=await person(a.name);return {ask:'Suspend '+who(p),run:()=>setStatus(p,'suspended')}},
  async restore_account(a){const p=await person(a.name,x=>['suspended','rejected'].includes(x.status));return {ask:'Restore '+who(p),run:()=>setStatus(p,'approved')}},
  async delete_accounts(a){
    let l;
    if(a.which==='named')l=[await person(a.name)];
    else{
      if(a.which!=='all'&&!(a.which==='role'&&a.role))throw new Error('[AI-19] Say which accounts to delete.');
      l=(await accounts()).filter(p=>p.role!=='owner'&&(a.which==='all'||p.role===a.role));
    }
    if(!l.length)return {show:['There are no accounts to delete. The owner account is kept.']};
    return {word:'DELETE',ask:'PERMANENTLY DELETE '+l.length+' account(s). This cannot be undone. Lecturers also lose their class sessions and attendance. Your owner account is kept.',
      list:l.map(who),run:async()=>{
        let n=0;
        for(const p of l){
          try{await rows(supabase.rpc('delete_account',{p_profile_id:p.id}));n++}
          catch(e){throw new Error('[AI-20] Deleted '+n+' of '+l.length+', then stopped at '+p.full_name+': '+explain(e))}
        }
        return 'Deleted '+n+' account(s).';
      }}},
  async change_role(a){const p=await person(a.name);return {ask:'Change '+who(p)+' to '+a.role,run:()=>rows(supabase.rpc('set_account_role',{p_profile_id:p.id,p_role:a.role})).then(()=>'Done.')}},
  async reset_phone(a){const p=await person(a.name,x=>x.role==='student');return {ask:'Let '+who(p)+' use a new phone',run:()=>changed(supabase.from('student_devices').delete().eq('student_id',p.id))}},
  async reset_id_tries(a){const p=await person(a.name,x=>x.role==='student');return {ask:'Give '+who(p)+' 5 new ID scan tries',run:()=>changed(supabase.from('identity_verification_requests').update({attempts:0}).eq('user_id',p.id))}},
  async update_settings(a){const v=Object.fromEntries(Object.entries(a).filter(([k])=>['registration_open','announcement','current_session','precise_radius','wide_radius','min_percent'].includes(k)));
    if(!Object.keys(v).length)throw new Error('[AI-12] Say which setting to change and the new value.');
    return {ask:'Change settings: '+Object.entries(v).map(([k,x])=>k.replace(/_/g,' ')+' = '+(x===''?'(empty)':x)).join(', '),run:()=>changed(supabase.from('app_settings').update(v).eq('id',1))}},
  async add_faculty(a){const u=(await rows(supabase.from('universities').select('id,name,code'))).find(x=>x.code==='RUN');
    return {ask:'Add faculty "'+a.name+'" to '+u.name,run:()=>changed(supabase.from('faculties').insert({university_id:u.id,name:a.name}))}},
  async add_department(a){const f=one(await rows(supabase.from('faculties').select('id,name').eq('active',true)),a.faculty,'faculty');
    return {ask:'Add department "'+a.name+'" to '+f.name,run:()=>changed(supabase.from('departments').insert({faculty_id:f.id,name:a.name}))}},
  async list_sessions(){const l=await rows(supabase.from('attendance_sessions').select('*').order('starts_at',{ascending:false}).limit(10));
    return {show:l.length?l.map(s=>s.course_code+' · '+when(s.starts_at)+(s.is_open&&new Date(s.expires_at)>new Date()?' · OPEN, PIN '+s.pin:'')):['No sessions yet.']}},
  async close_sessions(){const l=(await rows(supabase.from('attendance_sessions').select('*').eq('is_open',true))).filter(s=>new Date(s.expires_at)>new Date());
    if(!l.length)return {show:['No session is open.']};
    return {ask:'Close '+l.length+' session(s): '+l.map(s=>s.course_code).join(', '),run:async()=>{for(const s of l)await changed(supabase.from('attendance_sessions').update({is_open:false}).eq('id',s.id))}}},
  async open_session(a){
    const p=await person(a.lecturer_name,x=>x.role==='lecturer'&&x.status==='approved');
    const all=await rows(supabase.from('departments').select('id,name').eq('active',true));
    const d=all.find(x=>x.name.toLowerCase()===String(a.department).toLowerCase())||one(all,a.department,'department');
    const mode=a.mode==='neighbourhood'?'neighbourhood':'precise',minutes=a.minutes||20;
    return {ask:'Open '+a.course_code+' "'+a.course_title+'" for '+p.full_name+', '+d.name+' '+a.level+' Level, '+minutes+' minutes, '+mode+' location. Stand in the classroom.',run:async()=>{
      const c=await getLocation(mode);
      const pin=await rows(supabase.rpc('owner_open_session',{p_lecturer:p.id,p_course_code:a.course_code,p_course_title:a.course_title,p_lat:c.latitude,p_lng:c.longitude,p_duration:minutes,p_department:d.id,p_level:a.level,p_mode:mode,p_accuracy:c.accuracy}));
      return 'Session open. PIN: '+pin}}}
};

/* developer mode: the server proposes file changes; nothing uploads until Confirm */
const b64=text=>{let s='';for(const b of new TextEncoder().encode(text))s+=String.fromCharCode(b);return btoa(s)};
async function upload(c,text){
  const {data,error}=await supabase.functions.invoke('repo-upload',{body:{repo:c.repo,files:[{path:c.path,content:b64(text)}]}});
  if(error)throw new Error('[UP-09] Could not reach the uploader. Check your internet and try again.');
  if(data.error)throw new Error(data.error);
}
const block=(label,text)=>[h('small',{textContent:label}),h('pre',{textContent:text,style:'white-space:pre-wrap;word-break:break-word;max-height:220px;overflow:auto;font-size:12px'})];
function changeCard(c){
  const card=h('div',{className:'row'});
  const app=Object.values(APP_IDS).find(x=>x[0]===c.repo)?.[1]||c.repo;
  card.append(h('b',{textContent:(c.before===null?'New file':'Change')+' · '+app+' · '+c.path}),...c.why.map(t=>h('small',{textContent:t})),
    ...c.edits.flatMap(e=>[...(e.find?block('Remove',e.find):[]),...block('Add',e.replace)]),
    h('div',{className:'btns'},button('Confirm upload',async()=>{
      await upload(c,c.after);
      card.replaceChildren(note('Uploaded '+c.path+' to the '+app+'. Test it now.','success'));
      if(c.before!==null)card.append(button('Undo',async()=>{await upload(c,c.before);card.replaceChildren(note('Old version of '+c.path+' restored.','success'))},'secondary'));
    }),button('Cancel',async()=>card.replaceChildren(h('small',{textContent:'Cancelled.'})),'secondary')));
  return card;
}

/* updates, builds, class notices and timetable */
const APP_IDS={main:['Runattend-app','Main app'],admin:['Runattend-admin','Admin app'],control:['Runattend-control','God Control']};
const appOf=a=>{if(!Object.hasOwn(APP_IDS,a.app))throw new Error('[AI-21] Say which app: main, admin or control.');return APP_IDS[a.app]};
async function tools(body){
  const {data,error}=await supabase.functions.invoke('owner-tools',{body});
  if(error)throw new Error('[OWN-13] Could not reach the server. Check your internet and try again.');
  if(data.error)throw new Error(data.error);
  return data;
}
const department=async name=>{
  const all=await rows(supabase.from('departments').select('id,name').eq('active',true));
  return all.find(x=>x.name.toLowerCase()===String(name).toLowerCase())||one(all,name,'department');
};
const myId=async()=>(await supabase.auth.getUser()).data.user.id;
const DAYS=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
Object.assign(ACTIONS,{
  async publish_update(a){const [repo,label]=appOf(a);return {ask:'Publish the latest '+label+' files to every installed copy',run:async()=>{
    await tools({action:'publish',repo,notes:String(a.message||'')});return 'Published. Installed apps will offer "Update" when next opened.'}}},
  async build_apk(a){const [repo,label]=appOf(a);return {ask:'Build a new '+label+' APK',run:async()=>{
    const {link}=await tools({action:'build',repo});return 'Build started. In a few minutes, download it from '+link}}},
  async health_check(){const {lines}=await tools({action:'health'});return {show:lines.map(l=>(l.ok?'✓ ':'✗ ')+l.text)}},
  async post_announcement(a){const d=await department(a.department);
    return {ask:'Send to '+d.name+' '+a.level+' Level ('+a.course_code+'): '+a.message,run:async()=>{
      await changed(supabase.from('announcements').insert({lecturer_id:await myId(),department_id:d.id,level:a.level,course_code:a.course_code,body:a.message}))}}},
  async add_timetable(a){const d=await department(a.department);
    if(!DAYS[a.day-1])throw new Error('[AI-22] Say which day of the week.');
    return {ask:'Add '+a.course_code+' for '+d.name+' '+a.level+' Level, '+DAYS[a.day-1]+' at '+a.starts+(a.venue?', '+a.venue:''),run:async()=>{
      await changed(supabase.from('timetable').insert({lecturer_id:await myId(),department_id:d.id,level:a.level,course_code:a.course_code,day:a.day,starts:a.starts,venue:a.venue||null}))}}}
});

/* ask the developer for file changes and show each one for confirmation */
async function proposeFiles(command,box){
  box.replaceChildren(note('Reading your files. This can take a minute…'));
  try{
    const {data,error}=await supabase.functions.invoke('owner-developer',{body:{command}});
    if(error)throw error;if(data.error)throw new Error(data.error);
    box.replaceChildren(note(data.text||(data.changes.length?'Check each change below.':'I found nothing to change.')),...data.changes.map(changeCard));
  }catch(e){box.replaceChildren(note(explain(e),'error'))}
}

export async function assistantTab(area){
  const history=[];
  const input=h('textarea',{rows:3,placeholder:'e.g. approve all pending lecturers'}),out=h('div');
  const send=button('Send',async()=>{
    const command=input.value.trim();if(!command)return;
    out.replaceChildren(note('Thinking…'));
    try{
      const {data,error}=await supabase.functions.invoke('owner-assistant',{body:{command,history}});
      if(error)throw error;if(data.error)throw new Error(data.error);
      history.push(command);if(history.length>4)history.shift();
      out.replaceChildren();
      if(data.text)out.append(note(data.text));
      if(!data.actions.length&&!data.text)out.append(note('I did not understand. Try saying it another way.'));
      for(const act of data.actions){
        const card=h('div',{className:'row'});out.append(card);
        if(act.name==='fix_files'){await proposeFiles(command,card);continue}
        try{
          if(!Object.hasOwn(ACTIONS,act.name))throw new Error('[AI-09] That action is not available.');
          const r=await ACTIONS[act.name](act.args||{});
          if(r.show){card.append(...r.show.map(t=>h('small',{textContent:t})));continue}
          const cancel=button('Cancel',async()=>card.replaceChildren(h('small',{textContent:'Cancelled.'})),'secondary');
          const typed=r.word?h('input',{placeholder:'Type '+r.word+' to confirm',autocapitalize:'characters'}):null;
          card.append(h('b',{textContent:r.ask}),...(r.list||[]).map(t=>h('small',{textContent:t,style:'display:block'})),...(typed?[typed]:[]),h('div',{className:'btns'},button('Confirm',async()=>{
            if(typed&&typed.value.trim().toUpperCase()!==r.word)return alert('Type '+r.word+' to confirm.');
            const done=await r.run();card.replaceChildren(note(typeof done==='string'?done:'Done: '+r.ask,'success'))}),cancel));
        }catch(e){card.append(note(explain(e),'error'))}
      }
    }catch(e){out.replaceChildren(note(explain(e),'error'))}
  });
  const fix=button('Fix or build files',async()=>{
    const command=input.value.trim();if(!command)return;
    await proposeFiles(command,out);
  },'secondary');
  area.append(title('Assistant'),note('Type what you want. Nothing changes until you tap Confirm. Your typed command is sent to Google Gemini, so keep passwords out of it. Fix or build files also sends app files and recent problem reports to Gemini.'),field('Command',input),h('div',{className:'btns'},send,fix),out);
}
