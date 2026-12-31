import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
export const supabase=createClient('https://exjnnxwnyqbadkumipye.supabase.co','eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImV4am5ueHdueXFiYWRrdW1pcHllIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY4NTE5ODcsImV4cCI6MjExMjQyNzk4N30.2T3PS_-GzkyHGfAARpt5UQTD4UWGJIdv-hInM8EwCgk');
export const $=s=>document.querySelector(s);
const ERRORS={
 invalid_credentials:'[AUTH-01] Wrong email or password. Check both and try again.',
 email_not_confirmed:'[AUTH-02] Confirm your email first. Enter the code we emailed you.',
 user_already_exists:'[AUTH-03] This email is already registered. Log in instead.',
 email_exists:'[AUTH-03] This email is already registered. Log in instead.',
 otp_expired:'[AUTH-14] That code is wrong or has expired. Send a new code and try again.',
 weak_password:'[AUTH-04] That password is too weak. Use at least 8 characters, mixing letters and numbers.',
 email_address_invalid:'[AUTH-05] That email address is not accepted. Check the spelling or use another.',
 validation_failed:'[AUTH-06] Some details are not in the right format. Check them and try again.',
 over_email_send_rate_limit:'[AUTH-07] Too many emails were sent. Wait a while, then try again.',
 over_request_rate_limit:'[AUTH-08] Too many attempts. Wait a few minutes, then try again.',
 signup_disabled:'[AUTH-09] Registration is currently closed. Contact an administrator.',
 user_banned:'[AUTH-10] This account is blocked. Contact an administrator.',
 same_password:'[AUTH-12] Choose a password different from your old one.',
 PGRST116:'[ACC-01] Your login works but no profile was found. Contact an administrator.',
 '23503':'[DB-23] This is still in use, so it cannot be deleted. Turn it off instead.',
 '23505':'[DB-05] That already exists.',
 '23514':'[DB-14] A required detail is missing or not allowed.',
 '42501':'[DB-42] You do not have permission to do that.'
};
export function explain(err){
  const msg=String(err?.message||'');
  if(/^\[[A-Z]+-\d+\]/.test(msg))return msg;
  if(err?.status>=500&&navigator.onLine)return '[SRV-01] The server could not complete this, possibly while sending an email. Try again shortly, or contact an administrator.';
  if(!navigator.onLine||/failed to fetch|networkerror|load failed/i.test(msg)||err?.name==='AuthRetryableFetchError')return '[NET-01] Cannot reach the server. Check your internet connection and try again.';
  if(ERRORS[err?.code])return ERRORS[err.code];
  if(/database error saving new user/i.test(msg))return '[REG-20] Your account could not be saved. Your number may already be registered. Contact an administrator.';
  console.error(err);
  return '[APP-99] Something went wrong'+(err?.code?' ('+err.code+')':'')+'. Try again, and send this code to an administrator if it continues.';
}
export function h(tag,props={},...kids){const e=document.createElement(tag);Object.assign(e,props);e.append(...kids.flat(Infinity).filter(k=>k!==null&&k!==undefined&&k!==false));return e}
export const when=t=>new Date(t).toLocaleString('en-NG',{dateStyle:'medium',timeStyle:'short'});
export const note=(text,type='')=>h('div',{className:'notice '+type,textContent:text});
export const title=text=>h('h2',{className:'section-title',textContent:text});
export const field=(label,input)=>h('div',{className:'field'},h('label',{textContent:label}),input);
export const select=(list,value,blank)=>{const s=h('select',{},blank?h('option',{value:'',textContent:blank}):null,list.map(x=>h('option',{value:x.id??x,textContent:x.name??x})));if(value!=null)s.value=value;return s};
export function button(text,fn,cls='primary'){
  const b=h('button',{type:'button',className:cls,textContent:text});
  b.onclick=async()=>{const old=b.textContent;b.disabled=true;b.textContent='Please wait…';try{await fn()}catch(err){alert(explain(err))}finally{b.disabled=false;b.textContent=old}};
  return b;
}
export async function rows(query){const {data,error}=await query;if(error)throw error;return data||[]}
export async function changed(query){const d=await rows(query.select());if(!d.length)throw new Error('[ADM-02] You do not have permission to change this.');return d}
export function show(id){document.querySelectorAll('.panel').forEach(p=>p.classList.remove('active'));$('#'+id).classList.add('active');window.scrollTo(0,0)}
export function message(sel,msg,type=''){$(sel).replaceChildren(note(msg,type))}
export function sheet(...kids){const box=h('div',{className:'sheet'},kids),o=h('div',{className:'overlay'},box);document.body.append(o);return {box,close:()=>o.remove()}}

/* show / hide and change password */
export function addPasswordToggles(root=document){
  root.querySelectorAll('input[type=password]').forEach(i=>{
    if(i.parentElement.classList.contains('pw'))return;
    const wrap=h('div',{className:'pw'}),b=h('button',{type:'button',className:'secondary',textContent:'Show'});
    b.onclick=()=>{i.type=i.type==='password'?'text':'password';b.textContent=i.type==='password'?'Show':'Hide'};
    i.replaceWith(wrap);wrap.append(i,b);
  });
}
export function passwordSheet(){
  const a=h('input',{type:'password',autocomplete:'new-password'}),b=h('input',{type:'password',autocomplete:'new-password'}),msg=h('div');
  const s=sheet(h('h2',{textContent:'Change password'}),field('New password',a),field('Confirm new password',b),msg,
    button('Save password',async()=>{
      if(a.value.length<8)return msg.replaceChildren(note('[REG-14] Use at least 8 characters.','error'));
      if(a.value!==b.value)return msg.replaceChildren(note('[REG-13] The passwords do not match.','error'));
      const {error}=await supabase.auth.updateUser({password:a.value});if(error)return msg.replaceChildren(note(explain(error),'error'));
      s.close();alert('Password changed.');
    }),button('Cancel',()=>s.close(),'secondary'));
  addPasswordToggles(s.box);
}
/* email codes: confirm a new account or reset a password without leaving the app */
let resettingByCode=false;
export function codeSheet(email,type,onDone){
  const reset=type==='recovery';
  const code=h('input',{inputMode:'numeric',autocomplete:'one-time-code',maxLength:10,placeholder:'Code from your email'});
  const a=h('input',{type:'password',autocomplete:'new-password'}),msg=h('div');
  let verified=false;
  const say=(text,kind='error')=>msg.replaceChildren(note(text,kind));
  const s=sheet(h('h2',{textContent:reset?'Reset password':'Confirm your email'}),h('p',{className:'muted',textContent:'We sent a code to '+email+'. Check Spam too.'}),field('Code',code),reset?field('New password',a):null,msg,
    button(reset?'Save new password':'Confirm',async()=>{
      if(reset&&a.value.length<8)return say('[REG-14] Use at least 8 characters.');
      if(!verified){
        const token=code.value.replace(/\s/g,'');if(!/^\d{6,10}$/.test(token))return say('[AUTH-13] Type the code from your email.');
        resettingByCode=reset;
        const {data,error}=await supabase.auth.verifyOtp({email,token,type});
        if(error){resettingByCode=false;return say(explain(error))}
        verified=true;code.disabled=true;s.userId=data.user.id;
      }
      if(reset){const {error}=await supabase.auth.updateUser({password:a.value});if(error)return say(explain(error))}
      resettingByCode=false;s.close();
      if(reset)alert('Password changed.');
      if(onDone)await onDone(s.userId);
    }),
    button('Send a new code',async()=>{
      const {error}=reset?await supabase.auth.resetPasswordForEmail(email):await supabase.auth.resend({type:'signup',email});
      say(error?explain(error):'A new code has been sent.',error?'error':'success');
    },'secondary'),
    button('Cancel',()=>{resettingByCode=false;s.close()},'secondary'));
  addPasswordToggles(s.box);
}

export function wireAuthHelpers(){
  addPasswordToggles();
  $('#forgot').onclick=async()=>{const email=$('#loginForm').email.value.trim();if(!email)return message('#loginMsg','[AUTH-11] Type your email above first.','error');const {error}=await supabase.auth.resetPasswordForEmail(email);if(error)return message('#loginMsg',explain(error),'error');codeSheet(email,'recovery',()=>location.reload())};
  supabase.auth.onAuthStateChange(event=>{if(event==='PASSWORD_RECOVERY'&&!resettingByCode)setTimeout(passwordSheet,300)});
}

/* location */
export function askMode(){
  return new Promise(done=>{
    const b=(t,v,c)=>{const e=h('button',{type:'button',className:c,textContent:t});e.onclick=()=>{s.close();done(v)};return e};
    const s=sheet(h('h2',{textContent:'Which location?'}),h('p',{className:'muted',textContent:'Precise is for being in the classroom. Neighbourhood allows a wider area when GPS is weak; the lecturer must then confirm attendance.'}),
      b('Precise location','precise','primary'),b('Neighbourhood','neighbourhood','secondary'),b('Cancel',null,'secondary'));
  });
}
export function getLocation(mode){
  return new Promise((resolve,reject)=>{
    if(!navigator.geolocation)return reject(new Error('[LOC-02] This phone or browser cannot share location.'));
    const good=mode==='precise'?15:100,readings=[];let done=false,watch,limit;
    const status=h('p',{className:'muted',textContent:'Waiting for GPS…'});
    const cancel=h('button',{type:'button',className:'secondary',textContent:'Cancel'});
    const s=sheet(h('h2',{textContent:'Finding your location'}),status,cancel);
    const finish=err=>{
      if(done)return;done=true;clearTimeout(limit);navigator.geolocation.clearWatch(watch);s.close();
      if(err||!readings.length)return reject(err||new Error('[LOC-03] Finding your location took too long. Turn on GPS, move near a window and try again.'));
      const best=Math.min(...readings.map(r=>r.accuracy)),use=readings.filter(r=>r.accuracy<=best*1.5);
      let lat=0,lng=0,total=0;use.forEach(r=>{const w=1/Math.max(r.accuracy,1)**2;lat+=r.latitude*w;lng+=r.longitude*w;total+=w});
      resolve({latitude:lat/total,longitude:lng/total,accuracy:best});
    };
    cancel.onclick=()=>finish(new Error('[LOC-04] Location search cancelled.'));
    limit=setTimeout(()=>finish(),20000);
    watch=navigator.geolocation.watchPosition(p=>{
      readings.push(p.coords);const best=Math.min(...readings.map(r=>r.accuracy));
      status.textContent='Accurate to about '+Math.round(best)+' m. Keep still…';
      if(best<=good&&readings.length>=3)finish();
    },e=>{if(e.code===1){readings.length=0;finish(new Error('[LOC-01] Location permission is blocked. Allow location (and Precise location) for this site, then try again.'))}else if(!readings.length)status.textContent='No signal yet. Turn on GPS…'},
    {enableHighAccuracy:true,maximumAge:0});
  });
}

/* files */
export function loadScript(src){return new Promise((ok,no)=>{if(document.querySelector('script[src="'+src+'"]'))return ok();const s=h('script',{src});s.onload=ok;s.onerror=()=>{s.remove();no(new Error('[DL-01] Could not load a tool. Check your internet and try again.'))};document.head.append(s)})}
const label=r=>({PRESENT:'Present',PENDING:'To confirm',REJECTED:'Rejected',ABSENT:'Absent',OPEN:'Open'}[r]||r);
const HEAD=['#','Full name','Matric / Reg no.','Level','Status','Time marked','Note'];
const sheetRows=list=>list.map((r,i)=>[i+1,r.full_name,r.matric_number,r.level,label(r.status),r.marked_at?when(r.marked_at):'-',r.note||'']);
const fileName=s=>(s.course_code+'-'+s.starts_at.slice(0,10)).replace(/[^\w-]/g,'');
async function downloadPdf(s,lecturer){
  const list=await rows(supabase.rpc('session_attendance',{p_session_id:s.id}));
  await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js');
  await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js');
  const doc=new window.jspdf.jsPDF();doc.setFontSize(15);doc.text('RUNATTEND - Attendance Sheet',14,16);doc.setFontSize(10);
  doc.text([s.course_code+' - '+s.course_title,'Lecturer: '+lecturer,'Date: '+when(s.starts_at),'Present: '+list.filter(r=>r.present).length+'   Not present: '+list.filter(r=>!r.present).length],14,25);
  doc.autoTable({startY:46,head:[HEAD],body:sheetRows(list)});if(window.RA)await window.RA.saveFile(fileName(s)+'.pdf',doc.output('datauristring').split(',')[1]);else doc.save(fileName(s)+'.pdf');
}
async function downloadExcel(s,lecturer){
  const list=await rows(supabase.rpc('session_attendance',{p_session_id:s.id}));
  await loadScript('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js');
  const X=window.XLSX,ws=X.utils.aoa_to_sheet([['Course',s.course_code+' - '+s.course_title],['Lecturer',lecturer],['Date',when(s.starts_at)],[],HEAD,...sheetRows(list)]);
  ws['!cols']=[{wch:8},{wch:30},{wch:20},{wch:7},{wch:12},{wch:22},{wch:30}];
  const wb=X.utils.book_new();X.utils.book_append_sheet(wb,ws,'Attendance');if(window.RA)await window.RA.saveFile(fileName(s)+'.xlsx',X.write(wb,{type:'base64',bookType:'xlsx'}));else X.writeFile(wb,fileName(s)+'.xlsx');
}

/* one session: list, manual marking, downloads */
export async function drawRoll(session,target){
  const list=await rows(supabase.rpc('session_attendance',{p_session_id:session.id}));
  const mark=async(r,present,reason)=>{const why=reason||prompt('Reason for '+(present?'marking present':'removing')+' '+r.full_name+':');if(!why)return;await rows(supabase.rpc('manual_mark',{p_session_id:session.id,p_student_id:r.student_id,p_present:present,p_note:why}));await drawRoll(session,target)};
  const line=r=>h('div',{className:'row'},h('b',{textContent:r.full_name}),h('small',{textContent:r.matric_number+' · '+label(r.status)+(r.method==='manual'?' (manual)':'')+(r.note?' · '+r.note:'')}),
    h('div',{className:'btns'},r.status==='PENDING'?[button('Confirm',()=>mark(r,true,'Confirmed by lecturer')),button('Reject',()=>mark(r,false,'Not seen in class'),'secondary')]
      :r.status==='PRESENT'?button('Remove',()=>mark(r,false),'secondary'):button('Mark present',()=>mark(r,true),'secondary')));
  const group=(name,st)=>{const g=list.filter(r=>st.includes(r.status));return [h('h3',{textContent:name+': '+g.length}),...g.map(line)]};
  target.replaceChildren(...group('To confirm',['PENDING']),...group('Present',['PRESENT']),...group('Not present',['ABSENT','REJECTED']));
}
export function sessionButtons(s,lecturer,roll){
  return [button('Attendance list',()=>drawRoll(s,roll),'secondary'),button('PDF',()=>downloadPdf(s,lecturer),'secondary'),button('Excel',()=>downloadExcel(s,lecturer),'secondary')];
}

/* accounts */
export function waLink(phone,name){
  let n=String(phone||'').replace(/\D/g,'');if(!n)return null;if(n.startsWith('0'))n='234'+n.slice(1);
  return h('a',{className:'wa',href:'https://wa.me/'+n+'?text='+encodeURIComponent('Hello '+(name||'')+', this is RUNATTEND administration.'),target:'_blank',rel:'noopener',textContent:'WhatsApp'});
}
export async function accountsPanel(area,me,extra){
  const search=h('input',{placeholder:'Search name, email or number'}),roleBox=select([{id:'student',name:'Students'},{id:'lecturer',name:'Lecturers'},{id:'admin',name:'Admins'}],'','Everyone'),waiting=h('div'),others=h('div');
  let people=[],requests=[],phones=[],facs={},deps={};
  async function setStatus(u,status){await changed(supabase.from('profiles').update({status}).eq('id',u.id))}
  async function decide(u,ok){
    const reason=ok?'Checked and approved by administrator':prompt('Reason for rejecting '+u.full_name+' (at least 10 characters):');
    if(!reason)return;if(reason.trim().length<10)throw new Error('[ADM-01] Write a reason of at least 10 characters.');
    const req=requests.find(r=>r.user_id===u.id&&r.status==='pending_review');
    if(req)await rows(supabase.rpc('review_identity_verification_request',{p_request_id:req.id,p_decision:ok?'approve':'reject',p_reason:reason.trim()}));
    else await setStatus(u,ok?'approved':'rejected');
    await load();
  }
  function card(u){
    const req=requests.find(r=>r.user_id===u.id);
    const info=[u.email,u.faculty_id&&(facs[u.faculty_id]+' · '+deps[u.department_id]),u.matric_number&&'Matric / Reg: '+u.matric_number+' · '+u.level+' Level',u.staff_id&&'Staff ID: '+u.staff_id,u.phone&&'Phone: '+u.phone,'Status: '+u.status,u.role==='student'&&u.status==='pending'&&'ID scan tries: '+(req?.attempts||0)+' of 5'];
    const btns=h('div',{className:'btns'});
    if(u.id!==me.id&&u.role!=='owner'&&(me.role==='owner'||u.role!=='admin')){
      if(u.status==='pending')btns.append(button('Approve',()=>decide(u,true)),button('Reject',()=>decide(u,false),'secondary'));
      else if(u.status==='suspended'||u.status==='rejected')btns.append(button('Restore',async()=>{await setStatus(u,'approved');await load()}));
      else btns.append(button('Suspend',async()=>{if(!confirm('Suspend '+u.full_name+'?'))return;await setStatus(u,'suspended');await load()},'secondary'));
      if(u.role==='student'&&req?.attempts&&u.status==='pending')btns.append(button('Reset ID tries',async()=>{await changed(supabase.from('identity_verification_requests').update({attempts:0}).eq('id',req.id));await load()},'secondary'));
      if(phones.some(d=>d.student_id===u.id))btns.append(button('Reset phone',async()=>{if(!confirm('Let '+u.full_name+' use a new phone?'))return;await changed(supabase.from('student_devices').delete().eq('student_id',u.id));await load()},'secondary'));
      if(extra)btns.append(...extra(u,load));
    }
    if(u.role==='lecturer'){const w=waLink(u.phone,u.full_name);if(w)btns.append(w)}
    return h('div',{className:'row'},h('b',{textContent:(u.full_name||'(no name)')+' · '+u.role}),info.filter(Boolean).map(t=>h('small',{textContent:t})),btns);
  }
  function draw(){
    const q=search.value.toLowerCase(),match=u=>(!roleBox.value||u.role===roleBox.value)&&[u.full_name,u.email,u.matric_number,u.staff_id,u.phone].join(' ').toLowerCase().includes(q);
    const pend=people.filter(u=>u.status==='pending'&&match(u)),rest=people.filter(u=>u.status!=='pending'&&match(u));
    waiting.replaceChildren(...(pend.length?pend.map(card):[note('Nothing waiting for approval.')]));others.replaceChildren(...rest.map(card));
  }
  async function load(){
    const [a,b,f,d,p]=await Promise.all([rows(supabase.from('profiles').select('*').order('created_at',{ascending:false})),rows(supabase.from('identity_verification_requests').select('id,user_id,status,attempts')),rows(supabase.from('faculties').select('id,name')),rows(supabase.from('departments').select('id,name')),rows(supabase.from('student_devices').select('student_id'))]);
    people=a;requests=b;phones=p;facs=Object.fromEntries(f.map(x=>[x.id,x.name]));deps=Object.fromEntries(d.map(x=>[x.id,x.name]));draw();
  }
  search.oninput=draw;roleBox.onchange=draw;
  area.append(button('Refresh',load,'secondary'),field('Search',search),field('Show',roleBox),title('Waiting for approval'),waiting,title('All accounts'),others);
  await load();
}
