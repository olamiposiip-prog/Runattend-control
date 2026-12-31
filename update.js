// Shows "A new version is available" and reloads only when the person taps Update.
export function watchForUpdates(){
  if(window.Capacitor?.isNativePlatform?.()||!('serviceWorker' in navigator)||!location.protocol.startsWith('http'))return;
  let asked=false,box;
  const offer=worker=>{
    box?.remove();
    box=document.createElement('div');box.className='update-bar';box.setAttribute('role','alert');
    const text=document.createElement('span');text.textContent='A new version is available.';
    const later=document.createElement('button');later.type='button';later.className='secondary';later.textContent='Later';later.onclick=()=>box.remove();
    const now=document.createElement('button');now.type='button';now.className='primary';now.textContent='Update';
    now.onclick=()=>{asked=true;now.disabled=true;now.textContent='Updating…';worker.postMessage('SKIP_WAITING')};
    box.append(text,later,now);document.body.append(box);
  };
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(asked){asked=false;location.reload()}});
  navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'}).then(reg=>{
    if(reg.waiting&&navigator.serviceWorker.controller)offer(reg.waiting);
    const watch=w=>{if(!w)return;const ready=()=>{if(w.state==='installed'&&navigator.serviceWorker.controller)offer(w)};w.addEventListener('statechange',ready);ready()};
    // the new version may already be downloading before this code starts listening
    watch(reg.installing);
    reg.addEventListener('updatefound',()=>watch(reg.installing));
    const check=()=>{if(document.visibilityState==='visible')reg.update().catch(()=>{})};
    document.addEventListener('visibilitychange',check);setInterval(check,15*60*1000);
  }).catch(console.warn);
}
