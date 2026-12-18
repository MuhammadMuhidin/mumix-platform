import {closePools,runtimeRoleReady} from '../src/server/db.mjs';
try{
 if(!await runtimeRoleReady({beforeRetirement:true}))throw Error('Unsafe Booking database boundary');
}finally{await closePools();}
