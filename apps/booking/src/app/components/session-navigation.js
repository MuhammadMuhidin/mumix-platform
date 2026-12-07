'use client';

// Authentication changed: discard the previous document and its client-side
// router/cache state instead of performing a soft navigation with old session data.
export function reloadSessionPage(path){
 if(path!=='/login'&&path!=='/dashboard')throw Error('Invalid session destination');
 window.location.assign(new URL(path,window.location.origin).href);
}
