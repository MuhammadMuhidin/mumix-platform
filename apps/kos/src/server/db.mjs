import pg from 'pg';
import {digest,tokenPattern} from '../shared/platform-security.mjs';
import {createTenantDatabase,HttpError} from '../shared/platform-tenant-db.mjs';
export {HttpError};
export const {db,tx,principal,adminTask,tenantTask,once,audit}=createTenantDatabase({Pool:pg.Pool,digest,tokenPattern});
