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
    const r=await fetch(URL_BASE+'/rest/v1/app_releases?select=version,url,notes,checksum&checksum=not.is.null&app=eq.'+APP+'&order=version.desc&limit=1',{headers:{apikey:KEY}});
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
      try{const b=await updater.download({url:release.url,version:String(release.version),checksum:release.checksum});await updater.set({id:b.id});}
      catch(e){console.warn(e);text.textContent='[UPD-01] The update did not install. Send a screenshot of this: '+String(e&&e.message||e).slice(0,160);now.disabled=false;now.textContent='Update';}
    };
    box.append(text,later,now);document.body.append(box);
  }
  const run=()=>check().catch(console.warn);
  addEventListener('load',run);document.addEventListener('visibilitychange',run);
})();

// Android features. The website never runs this.
(function(){
  const cap=window.Capacitor;
  if(!cap||!cap.isNativePlatform||!cap.isNativePlatform())return;
  const P=cap.Plugins;
  const store={get:k=>{try{return localStorage.getItem(k)}catch{return null}},set:(k,v)=>{try{localStorage.setItem(k,v)}catch{}}};
  window.RA={
    async saveFile(name,base64){
      const f=await P.Filesystem.writeFile({path:name,data:base64,directory:'CACHE'});
      await P.Share.share({title:name,files:[f.uri]}).catch(e=>{if(!/cancel/i.test(e.message))throw e});
    },
    async checkFakeGps(){
      if(!P.BleAdvertiser)return;
      const r=await P.BleAdvertiser.fakeGps().catch(()=>null);
      if(r&&r.fake)throw new Error('[LOC-09] A fake location app seems to be on. Turn it off and try again.');
    },
    async scanQr(){
      const S=P.BarcodeScanner;
      if(!(await S.isGoogleBarcodeScannerModuleAvailable()).available){
        await S.installGoogleBarcodeScannerModule();
        throw new Error('[QR-01] The scanner is being installed. Wait a minute, then tap Scan again.');
      }
      const {barcodes}=await S.scan({formats:['QR_CODE']});
      const text=barcodes[0]&&barcodes[0].rawValue||'';
      const m=text.match(/(?:code=|^)(\d{6})(?!\d)/);
      if(!m)throw new Error('[QR-02] That is not a RUNATTEND class code.');
      return m[1];
    }
  };
  // Android back button: close a sheet, else use the screen's Back button, else leave the app running
  P.App&&P.App.addListener('backButton',()=>{
    const sheets=document.querySelectorAll('.overlay');
    if(sheets.length)return sheets[sheets.length-1].remove();
    const back=[...document.querySelectorAll('.panel.active button, .panel.active a')].find(b=>/^back/i.test(b.textContent.trim()));
    if(back)return back.click();
    P.App.minimizeApp();
  });
  // email and class links that open the app
  const openLink=url=>{try{const u=new URL(url);if(u.origin===window.WEB_URL&&(u.search||u.hash))location.replace('/index.html'+u.search+u.hash)}catch{}};
  P.App&&P.App.addListener('appUrlOpen',e=>openLink(e.url));
  P.App&&P.App.getLaunchUrl().then(r=>{if(r&&r.url&&!sessionStorage.getItem('ra-launched')){sessionStorage.setItem('ra-launched','1');openLink(r.url)}});

  addEventListener('load',()=>{
    const offline=document.createElement('div');offline.className='update-bar';offline.style.bottom='auto';offline.style.top='8px';
    offline.innerHTML='<span>No internet connection.</span>';
    const show=s=>{if(s.connected)offline.remove();else document.body.append(offline)};
    if(P.Network){P.Network.getStatus().then(show);P.Network.addListener('networkStatusChange',show)}

    // fingerprint or face lock, off until the person turns it on
    const B=P.NativeBiometric;if(!B)return;
    const verify=()=>B.verifyIdentity({reason:'Unlock RUNATTEND',title:'Unlock RUNATTEND',useFallback:true});
    B.isAvailable({useFallback:true}).then(({isAvailable})=>{
      if(!isAvailable)return;
      const toggle=document.createElement('button');toggle.type='button';toggle.className='secondary';
      const paint=()=>toggle.textContent='App lock: '+(store.get('ra-lock')==='1'?'On':'Off');paint();
      toggle.onclick=async()=>{try{await verify();store.set('ra-lock',store.get('ra-lock')==='1'?'0':'1');paint()}catch{}};
      document.body.append(toggle);
      if(store.get('ra-lock')!=='1')return;
      const cover=document.createElement('div');cover.style.cssText='position:fixed;inset:0;z-index:100;background:#081d36;display:flex;align-items:center;justify-content:center';
      const unlock=document.createElement('button');unlock.type='button';unlock.className='primary';unlock.textContent='Unlock';unlock.style.width='auto';
      unlock.onclick=()=>verify().then(()=>cover.remove()).catch(()=>{});
      cover.append(unlock);document.body.append(cover);unlock.onclick();
    });
  });
})();

// Refresh button: reloads the screen with the latest information and checks for updates
addEventListener('load',()=>{
  const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent='Refresh';
  b.style.cssText='display:block;width:auto;margin:8px 12px 8px auto';
  b.onclick=()=>location.reload();
  document.body.prepend(b);
});
