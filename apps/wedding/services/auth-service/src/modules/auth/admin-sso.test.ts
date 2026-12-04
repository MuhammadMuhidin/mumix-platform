import { describe, expect, it } from 'vitest';
import { identityClaims } from './admin-sso';
const claims={iss:'https://auth.mumix.biz.id/realms/mumix-admin',sub:'operator-1',sid:'session-1',aud:'mumix-wedding',amr:['pwd','otp'],mumix_roles:['wedding-admin']};
describe('Wedding admin OIDC claims policy',()=>{
 it('accepts explicit Wedding admin role after OIDC verification',()=>expect(identityClaims(claims).subject).toBe('operator-1'));
 it('requires a second factor and this client audience',()=>{
   expect(()=>identityClaims({...claims,amr:['pwd']})).toThrow();
   expect(()=>identityClaims({...claims,aud:'mumix-order'})).toThrow();
 });
 it('rejects other product role',()=>expect(()=>identityClaims({...claims,mumix_roles:['cash-admin']})).toThrow());
 it('rejects another issuer or absent sid',()=>{expect(()=>identityClaims({...claims,iss:'https://other.example'})).toThrow();expect(()=>identityClaims({...claims,sid:''})).toThrow();});
});
