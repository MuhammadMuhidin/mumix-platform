const issuer='https://auth.mumix.biz.id/realms/mumix-admin';
const products=Object.freeze([
 {role:'wedding-admin',name:'MUMIX Wedding',url:'https://wedding.mumix.biz.id/admin/login'},
 {role:'cash-admin',name:'MUMIX Cash',url:'https://cash.mumix.biz.id/api/admin/sso/start'},
 {role:'order-admin',name:'MUMIX Order',url:'https://order.mumix.biz.id/api/admin/sso/start'},
 {role:'booking-admin',name:'MUMIX Booking',url:'https://booking.mumix.biz.id/api/admin/sso/start'},
]);
// Accept only the claims of an ID token already validated by openid-client.
export function permittedProducts(claims){
 if(!claims||claims.iss!==issuer||typeof claims.sub!=='string'||!claims.sub||!Array.isArray(claims.mumix_roles))throw new Error('Invalid identity');
 return products.filter(p=>claims.mumix_roles.includes(p.role));
}
