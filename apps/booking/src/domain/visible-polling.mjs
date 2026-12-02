// Booking-only read polling. Never use this for mutations.
export function visiblePolling({run,cancel=()=>{},document:doc,window:win,interval=5000}){
 let stopped=false, pending=false, again=false, suspended=false;
 const active=()=>!suspended&&doc.visibilityState==='visible'&&win.navigator.onLine!==false;
 async function tick(){
  if(stopped||!active())return;
  if(pending)return;
  pending=true;
  try{await run();}finally{pending=false;if(again){again=false;void tick();}}
 }
 function resume(){if(!active()){again=false;cancel();return;}if(pending){again=true;return;}void tick();}
 function pause(){again=false;cancel();}
 function visibility(){if(active())resume();else pause();}
 function pagehide(){suspended=true;pause();}
 function pageshow(){suspended=false;resume();}
 const timer=win.setInterval(()=>void tick(),interval);
 doc.addEventListener('visibilitychange',visibility);
 win.addEventListener('online',resume);
 win.addEventListener('offline',pause);
 win.addEventListener('pageshow',pageshow);
 win.addEventListener('pagehide',pagehide);
 void tick();
 return ()=>{stopped=true;again=false;win.clearInterval(timer);doc.removeEventListener('visibilitychange',visibility);win.removeEventListener('online',resume);win.removeEventListener('offline',pause);win.removeEventListener('pageshow',pageshow);win.removeEventListener('pagehide',pagehide);cancel();};
}

export function cancelRead(ref){const current=ref.current;ref.current=null;current?.abort();}
export function beginRead(ref,force=false){if(ref.current&&!force)return null;if(force)cancelRead(ref);const controller=new AbortController();ref.current=controller;return controller;}
export function currentRead(ref,controller){return ref.current===controller&&!controller.signal.aborted;}
export function finishRead(ref,controller){if(ref.current===controller)ref.current=null;}
export function readSignal(controller){return typeof AbortSignal.any==='function'&&typeof AbortSignal.timeout==='function'?AbortSignal.any([controller.signal,AbortSignal.timeout(15000)]):controller.signal;}
export function activeRead(){return document.visibilityState==='visible'&&navigator.onLine!==false;}
export function friendlyError(error,fallback='Permintaan belum dapat diproses. Silakan coba kembali.'){
 if(error?.status===401)return 'Sesi masuk berakhir. Silakan masuk kembali.';
 if(error?.status>=500)return 'Layanan sedang terganggu. Silakan coba kembali.';
 if(error?.name==='TimeoutError')return 'Pembaruan data terlalu lama. Sistem akan mencoba kembali.';
 if(error instanceof TypeError||error?.name==='SyntaxError'||/^(fetch failed|failed to fetch|load failed|networkerror|network request failed)/i.test(error?.message||''))return 'Koneksi terganggu. Periksa koneksi internet Anda.';
 return error?.message||fallback;
}
export function mutationError(error){return error?.status&&error.status<500?friendlyError(error):'Hasil tindakan belum dapat dipastikan. Periksa status terbaru sebelum mengulangi tindakan.';}
export async function responseJson(response){
 let data;
 try{data=await response.json();}catch{const error=new Error('Respons layanan tidak dapat dibaca.');error.status=response.ok?502:response.status;throw error;}
 if(!response.ok){const error=new Error(data?.error||'Permintaan gagal.');error.status=response.status;throw error;}
 return data;
}
