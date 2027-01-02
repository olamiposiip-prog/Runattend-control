import {supabase,h,note,title,field,select,button} from './common.js';

const APPS=[{id:'Runattend-app',name:'Main app'},{id:'Runattend-admin',name:'Admin app'},{id:'Runattend-control',name:'God Control'}];
const base64=file=>new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result.split(',')[1]||'');r.onerror=no;r.readAsDataURL(file)});

export async function uploadTab(area){
  const app=select(APPS,'','Choose an app'),folder=h('input',{placeholder:'Leave empty for the top folder'}),
    picker=h('input',{type:'file',multiple:true}),out=h('div');
  const review=button('Upload',async()=>{
    const repo=app.value,files=[...picker.files],dir=folder.value.trim().replace(/^\/+|\/+$/g,'');
    if(!repo||!files.length)return out.replaceChildren(note('Choose an app and at least one file.','error'));
    const paths=files.map(f=>(dir?dir+'/':'')+f.name);
    const cancel=button('Cancel',async()=>out.replaceChildren(),'secondary');
    out.replaceChildren(h('b',{textContent:'Upload to '+app.selectedOptions[0].textContent+': '+paths.join(', ')+'. Files with the same name are replaced.'}),
      h('div',{className:'btns'},button('Confirm',async()=>{
        const body={repo,files:await Promise.all(files.map(async(f,i)=>({path:paths[i],content:await base64(f)})))};
        const {data,error}=await supabase.functions.invoke('repo-upload',{body});
        if(error)throw new Error('[UP-09] Could not reach the uploader. Check your internet and try again.');
        if(data.error)throw new Error(data.error);
        picker.value='';
        out.replaceChildren(note('Saved to GitHub.'+(data.private?' This repository is private, so Netlify may not publish until you make it public.':' Netlify will publish it shortly.'),'success'));
      }),cancel));
  });
  area.append(title('Upload files'),field('App',app),field('Folder',folder),field('Files',picker),review,out);
}
