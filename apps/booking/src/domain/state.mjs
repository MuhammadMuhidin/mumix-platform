// Pure domain policy. Payment evidence and actual money are separate.
const edges = Object.freeze({
 held:['proof_pending','approval_pending','confirmed','cancelled','expired'],
 proof_pending:['correction','approval_pending','confirmed','rejected','cancelled'],
 correction:['proof_pending','cancelled','expired'],
 approval_pending:['confirmed','rejected','cancelled','expired'],
 confirmed:['checked_in','cancelled','no_show'],
 checked_in:['completed'],
 completed:[],cancelled:[],rejected:[],expired:[],no_show:[]
});
export function canTransition(from,to) { return Object.hasOwn(edges,from) && edges[from].includes(to); }
export function isTerminal(status) { return Object.hasOwn(edges,status) && edges[status].length===0; }
export function access({suspension,expiresAt,publication}, action, now) {
 if (suspension==='blocked') return false;
 if (!['none','limited'].includes(suspension)) return false;
 const active=suspension==='none' && Number.isFinite(Date.parse(expiresAt)) && Date.parse(expiresAt)>now;
 switch(action) {
 case 'read': case 'settle': return true;
 case 'public_book': return active && publication==='live';
 case 'manual_book': case 'configure': case 'reschedule': return active;
 default: return false;
 }
}
export function assertTransition(from,to) {
 if (!canTransition(from,to)) throw new Error('INVALID_TRANSITION');
}
