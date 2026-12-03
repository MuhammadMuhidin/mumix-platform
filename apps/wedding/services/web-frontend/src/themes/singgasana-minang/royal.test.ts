import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { motionRules } from './motion';
const read=(path:string)=>readFileSync(new URL(path, import.meta.url),'utf8');
describe('Singgasana Minang',()=>{
 it('has independent art and motion for all chapters',()=>{
  const art=read('./ambient-scene.tsx');
  for(const chapter of ['cover','salam','doa','mempelai','acara','kisah','galeri','hadiah','ucapan','penutup'])expect(art).toContain(chapter+':');
  expect(motionRules.length).toBeGreaterThanOrEqual(10);
  expect(read('./motion.css')).toContain('prefers-reduced-motion:reduce');
  expect(read('./motion-stage.tsx')).toContain('IntersectionObserver');
 });
 it('registers inactive and does not update LIVE invitations',()=>{
  const sql=read('../../../../invitation-service/prisma/migrations/20261203180000_singgasana_minang_theme/migration.sql');
  expect(sql).toContain("'singgasana-minang'");expect(sql).not.toMatch(/UPDATE\s+"Invitation"/i);
  expect(read('../../../../order-service/prisma/migrations/20261203180000_singgasana_minang_availability/migration.sql')).toContain("('singgasana-minang',false)");
 });
});
