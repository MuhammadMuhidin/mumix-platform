import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
describe('Minangkabau cover integration',()=>{
  for(const id of ['minangkala','singgasana-minang']){
    it(id+' ships its own real cover asset',()=>{
      const path='demo-id-2026-'+id+'-cover.webp';
      const photo=readFileSync(new URL('../../public/storefront/'+path,import.meta.url));
      expect(photo.toString('ascii',0,4)).toBe('RIFF');
      expect(photo.toString('ascii',8,12)).toBe('WEBP');
      expect(photo.length).toBeGreaterThan(4000);
      const css=readFileSync(new URL('../app/storefront.css',import.meta.url),'utf8');
      expect(css).toContain(path+'?v=minang-cover-1');
      const sql=readFileSync(new URL('../../../invitation-service/prisma/migrations/20261203185000_minang_cover_photographs/migration.sql',import.meta.url),'utf8');
      expect(sql).toContain(path+'?v=minang-cover-1');
    });
  }
});
