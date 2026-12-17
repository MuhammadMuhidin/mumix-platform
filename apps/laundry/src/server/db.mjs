import pg from 'pg';
import {digest,tokenPattern} from '../shared/platform-security.mjs';
import {createTenantDatabase,HttpError} from '../shared/platform-tenant-db.mjs';
export {HttpError};
export const {db,runtimeRoleReady,tx,principal,adminTask,tenantTask,once,audit}=createTenantDatabase({product:'laundry',Pool:pg.Pool,digest,tokenPattern});
