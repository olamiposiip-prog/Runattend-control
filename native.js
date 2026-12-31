// Android app only: sends email links to the website and offers updates published from God Control.
(function(){
  const cap=window.Capacitor;
  if(!cap||!cap.isNativePlatform||!cap.isNativePlatform())return;
  window.WEB_URL='https://runattend-run.netlify.app';
  const APP='Runattend-control',BUILT=Number('__BUILT__')||0;
  const updater=cap.Plugins&&cap.Plugins.CapacitorUpdater;
  if(!updater)return;
  const URL_BASE='https://exjnnxwnyqbadkumipye.supabase.co';
  const KEY='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImV4am5ueHdueXFiYWRrdW1pcHllIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY4NTE5ODcsImV4cCI6MjExMjQyNzk4N30.2T3PS_-GzkyHGfAARpt5UQTD4UWGJIdv-hInM8EwCgk';
  let broken=false;
  addEventListener('error',()=>{broken=true});
  // a downloaded version that never reaches this line is rolled back by the updater
  addEventListener('load',()=>setTimeout(()=>{if(!broken)updater.notifyAppReady().catch(console.warn)},1500));

  let showing=false;
  async function check(){
    if(showing||document.visibilityState!=='visible')return;
    const r=await fetch(URL_BASE+'/rest/v1/app_releases?select=version,url,notes&app=eq.'+APP+'&order=version.desc&limit=1',{headers:{apikey:KEY}});
    if(!r.ok)return;
    const [latest]=await r.json();
    if(latest&&Number(latest.version)>BUILT)offer(latest);
  }
  function offer(release){
    showing=true;
    const box=document.createElement('div');box.className='update-bar';box.setAttribute('role','alert');
    const text=document.createElement('span');text.textContent='A new version is available.'+(release.notes?' '+release.notes:'');
    const later=document.createElement('button');later.type='button';later.className='secondary';later.textContent='Later';later.onclick=()=>box.remove();
    const now=document.createElement('button');now.type='button';now.className='primary';now.textContent='Update';
    now.onclick=async()=>{
      now.disabled=true;now.textContent='Updating…';
      try{const b=await updater.download({url:release.url,version:String(release.version)});await updater.set({id:b.id});}
      catch(e){console.warn(e);text.textContent='[UPD-01] The update did not download. Check your internet and try again.';now.disabled=false;now.textContent='Update';}
    };
    box.append(text,later,now);document.body.append(box);
  }
  const run=()=>check().catch(console.warn);
  addEventListener('load',run);document.addEventListener('visibilitychange',run);
})();
