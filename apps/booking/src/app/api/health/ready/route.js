import {GET as readiness} from '../route.js';
export const dynamic='force-dynamic';
export async function GET(){return readiness();}
