const issuer='https://auth.mumix.biz.id/realms/mumix-admin';
const products=Object.freeze([
 {role:'wedding-admin',name:'MUMIX Wedding',url:'https://wedding.mumix.biz.id/admin/login'},
 {role:'cash-admin',name:'MUMIX Cash',url:'https://cash.mumix.biz.id/api/admin/sso/start'},
 {role:'order-admin',name:'MUMIX Order',url:'https://order.mumix.biz.id/api/admin/sso/start'},
 {role:'booking-admin',name:'MUMIX Booking',url:'https://booking.mumix.biz.id/api/admin/sso/start'},
]);
// Accept only the claims of an ID token already validated by openid-client.
export function permittedProducts(claims){
 if(!claims||claims.iss!==issuer||typeof claims.sub!=='string'||!claims.sub)throw new Error('Invalid identity');
 const audience=Array.isArray(claims.aud)?claims.aud:[claims.aud];
 if(!audience.includes('mumix-portal')||(claims.azp!==undefined&&claims.azp!=='mumix-portal')||(audience.length>1&&claims.azp!=='mumix-portal'))throw new Error('Invalid audience');
 const methods=claims.amr;
 if(!Array.isArray(methods)||!methods.includes('pwd')||!(methods.includes('otp')||methods.includes('recovery_code')))throw new Error('MFA required');
 const roles=claims.mumix_roles??[];
 if(!Array.isArray(roles)||!roles.every(role=>typeof role==='string'))throw new Error('Invalid roles');
 return products.filter(p=>roles.includes(p.role));
}
