/* Updates, health check and attendance report tabs */
import {supabase,h,note,title,field,select,button,rows} from './common.js';

const APPS=[{id:'Runattend-app',name:'Main app'},{id:'Runattend-admin',name:'Admin app'},{id:'Runattend-control',name:'God Control'}];
async function call(body){
  const {data,error}=await supabase.functions.invoke('owner-tools',{body});
  if(error)throw new Error('[OWN-13] Could not reach the server. Check your internet and try again.');
  if(data.error)throw new Error(data.error);
  return data;
}

export async function updatesTab(area){
  const app=select(APPS,'Runattend-app'),notes=h('input',{placeholder:'What changed (optional)',maxLength:200}),out=h('div');
  area.append(title('Updates and APKs'),field('App',app),field('Message',notes),
    h('p',{textContent:'Publish sends the latest files to installed Android apps, which then show an Update button. Test your change on the website first.'}),
    h('div',{className:'btns'},
      button('Publish update',async()=>{
        if(!confirm('Publish the latest '+app.selectedOptions[0].textContent+' files to every installed copy?'))return;
        out.replaceChildren(note('Publishing…'));
        await call({action:'publish',repo:app.value,notes:notes.value.trim()});
        out.replaceChildren(note('Published. Installed apps will offer "Update" when they are next opened.','success'));
      }),
      button('Build new APK',async()=>{
        const {link}=await call({action:'build',repo:app.value});
        out.replaceChildren(note('Build started. It takes a few minutes. Download it from the newest run on the page below.','success'),h('a',{href:link,target:'_blank',rel:'noopener',textContent:'Open builds on GitHub'}));
      },'secondary')),out);
}

export async function healthTab(area){
  const out=h('div');
  const check=async()=>{
    out.replaceChildren(note('Checking…'));
    try{const {lines}=await call({action:'health'});out.replaceChildren(...lines.map(l=>note((l.ok?'✓ ':'✗ ')+l.text,l.ok?'success':'error')))}
    catch(e){out.replaceChildren(note(e.message,'error'))}
  };
  area.append(title('Health check'),button('Check again',check,'secondary'),out);
  await check();
}

/* reads a whole table in pages, because one request returns at most 1000 rows */
async function all(table,columns){
  const list=[];
  for(let from=0;;from+=1000){
    const page=await rows(supabase.from(table).select(columns).order('id').range(from,from+999));
    list.push(...page);
    if(page.length<1000)return list;
  }
}

export async function reportsTab(area){
  const [students,sessions,records,settings,deps]=await Promise.all([
    all('profiles','id,full_name,matric_number,level,department_id,role,status,created_at'),
    all('attendance_sessions','id,department_id,level,expires_at,course_code'),
    all('attendance_records','id,session_id,student_id,status'),
    rows(supabase.from('app_settings').select('min_percent').eq('id',1)),
    all('departments','id,name')]);
  const min=settings[0]?.min_percent??75,dep=Object.fromEntries(deps.map(d=>[d.id,d.name])),now=new Date();
  const marks=new Map(records.map(r=>[r.student_id+r.session_id,r.status]));
  // same rule as the attendance sheet: sessions for the student's class after joining, plus any session they marked
  const report=students.filter(s=>s.role==='student'&&['active','approved'].includes(s.status)).map(s=>{
    const mine=sessions.filter(x=>marks.has(s.id+x.id)||(new Date(x.expires_at)<now&&x.department_id===s.department_id&&x.level===s.level&&new Date(s.created_at)<=new Date(x.expires_at)));
    const present=mine.filter(x=>marks.get(s.id+x.id)==='PRESENT').length;
    return {s,total:mine.length,present,percent:mine.length?Math.round(present*100/mine.length):null};
  }).filter(r=>r.total).sort((a,b)=>a.percent-b.percent);
  const low=report.filter(r=>r.percent<min);
  const line=r=>r.s.full_name+' ('+r.s.matric_number+', '+(dep[r.s.department_id]||'')+' '+r.s.level+'): '+r.percent+'% ('+r.present+' of '+r.total+')';
  const list=l=>l.map(r=>h('div',{className:'row'},h('small',{textContent:line(r)})));
  const courses={};sessions.forEach(x=>{const c=courses[x.course_code]??={held:0,marked:0};c.held++;c.marked+=records.filter(r=>r.session_id===x.id&&r.status==='PRESENT').length});
  const semester=['SEMESTER REPORT','Sessions: '+sessions.length,...Object.entries(courses).sort().map(([code,c])=>code+': '+c.held+' sessions, '+c.marked+' attendances'),
    ...deps.map(d=>{const g=report.filter(r=>r.s.department_id===d.id);return g.length?d.name+': '+g.length+' students, average '+Math.round(g.reduce((n,r)=>n+r.percent,0)/g.length)+'%':null}).filter(Boolean)];
  area.append(title('Semester summary'),...semester.slice(1).map(t=>h('small',{textContent:t,style:'display:block'})),
    button('Copy semester report',async()=>{await navigator.clipboard.writeText(semester.join('\n'));alert('Copied.')},'secondary'));
  area.append(title('Attendance report'),note(sessions.length+' sessions · '+report.length+' students with classes · '+low.length+' below '+min+'%'),
    button('Copy the full report',async()=>{await navigator.clipboard.writeText(report.map(line).join('\n'));alert('Copied.')},'secondary'),
    h('h3',{textContent:'Below '+min+'%'}),...(low.length?list(low):[note('Nobody is below the minimum.')]),
    h('h3',{textContent:'Everyone else'}),...list(report.filter(r=>r.percent>=min)));
}
