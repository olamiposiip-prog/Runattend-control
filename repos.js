import {supabase,h,note} from './common.js';

const LABELS={'Runattend-app':'Main app','Runattend-admin':'Admin app','Runattend-control':'Control app'};
async function call(body){
  const {data,error}=await supabase.functions.invoke('repo-switch',{body});
  if(error)throw new Error('[REPO-09] Could not reach the switch. Check your internet and try again.');
  if(data.error)throw new Error(data.error);
  return data;
}

/* one switch per repository: on = public, off = private */
export async function reposTab(area){
  const msg=h('div'),list=h('div');
  area.append(h('h2',{textContent:'Repositories'}),h('p',{textContent:'On means public. Your websites stay online either way. Netlify only publishes new changes while a repository is public.'}),msg,list);
  list.append(h('p',{textContent:'Loading…'}));
  let repos;
  try{repos=(await call({})).repos}catch(e){list.replaceChildren();msg.replaceChildren(note(e.message,'error'));return}
  const rows=repos.map(repo=>{
    const input=h('input',{type:'checkbox',className:'switch',checked:!repo.private}),state=h('small');
    input.setAttribute('role','switch');input.setAttribute('aria-label',LABELS[repo.name]+' is public');
    const paint=()=>{input.checked=!repo.private;state.textContent=repo.private?'Private':'Public'};paint();
    input.onchange=async()=>{
      input.disabled=true;state.textContent='Changing…';msg.replaceChildren();
      try{repo.private=(await call({repo:repo.name,private:!input.checked})).private}catch(e){msg.replaceChildren(note(e.message,'error'))}
      paint();input.disabled=false;
    };
    return h('label',{className:'switch-row'},h('span',{},h('strong',{textContent:LABELS[repo.name]}),state),input);
  });
  list.replaceChildren(...rows);
}
