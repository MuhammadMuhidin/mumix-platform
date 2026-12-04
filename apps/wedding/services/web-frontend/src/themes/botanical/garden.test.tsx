import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { BotanicalAtmosphere } from './ambient-scene';
import { GardenSprig, GardenGate, GardenGift } from './garden-art';
import { BotanicalCouple } from './couple';
import { motionRules } from './motion';
import { themeLabels } from '../presentation';
import type { InvitationProps } from '../invitation';

describe('Botanical cohesive garden', () => {
  it('keeps leaves rooted to the stem and only petals, butterflies and light airborne', () => {
    for (const chapter of [undefined,'salam','doa','mempelai','acara','galeri','kisah','ucapan','hadiah','penutup']) {
      const html = renderToStaticMarkup(<BotanicalAtmosphere chapter={chapter}/>);
      expect(html).toContain('aria-hidden="true"');
      expect(html.match(/data-garden-stem="main"/g)).toHaveLength(chapter ? 4 : 2);
      if (chapter) expect(html).toContain(`data-garden-crown="${chapter}"`);
      expect(html).not.toMatch(/theme-atmosphere-item--(?:leaf|flower|sprig)/);
      expect(html.match(/class="garden-petal garden-air-/g)).toHaveLength(4);
    }
    const sprig = renderToStaticMarkup(<GardenSprig/>);
    expect(sprig).toContain('M132 174L119 150L102 126L91 104L78 82L69 60L60 38L54 23');
    expect(sprig.match(/class="garden-leaf garden-phase-/g)).toHaveLength(9);
    expect(sprig.match(/class="garden-blossom garden-phase-/g)).toHaveLength(5);
    expect(renderToStaticMarkup(<GardenGate/>)).toContain('garden-lantern');
    expect(renderToStaticMarkup(<GardenGift/>)).toContain('garden-gift-ribbon');
  });

  it('renders floral ornaments only for actual customer portraits, with demo and LIVE URLs', () => {
    const id = '00000000-0000-4000-8000-000000000099';
    const labels = themeLabels.parse(Object.fromEntries(Object.keys(themeLabels.shape).map(key=>[key,key])));
    const props: InvitationProps = { labels, slug:'example', guestName:'Tamu', children:null, content:{
      bride:'Laras',groom:'Bima',bridePhoto:id,events:[],story:'',gift:{bank:'',account:'',holder:''},
      family:{brideFather:'Bapak Hendra',brideMother:'Ibu Ratna',brideChildOrder:'pertama',groomFather:'',groomMother:'',groomChildOrder:''},
      media:[{id,kind:'PHOTO'}],
    }};
    const live = renderToStaticMarkup(<BotanicalCouple {...props}/>);
    const demo = renderToStaticMarkup(<BotanicalCouple {...props} demoMedia={{[id]:'/demo.webp'}}/>);
    expect(live).toContain('/api/media/example/'+id);
    expect(demo).toContain('/demo.webp');
    expect(live.match(/class="garden-portrait-flora"/g)).toHaveLength(1);
    expect(renderToStaticMarkup(<BotanicalCouple {...props} content={{...props.content,media:[]}}/>)).not.toContain('garden-portrait-flora');
  });

  it('uses one controller and four stylesheets with real slide and fade keyframes', () => {
    const read = (name:string) => readFileSync(new URL('./'+name,import.meta.url),'utf8');
    const source = read('index.tsx');
    expect(source.match(/import '\.\/[^']+\.css';/g)).toHaveLength(4);
    expect(source).not.toContain('ThemeMotion');
    expect(read('motion-controller.tsx').match(/new IntersectionObserver/g)).toHaveLength(3);
    expect(motionRules).toHaveLength(11);
    for (const rule of motionRules) {
      expect(rule.selector).not.toMatch(/\b(?:img|dialog)\b|experience-nav/);
      expect(read('motion.css')).toContain('@keyframes '+rule.name);
    }
    expect(read('motion.css')).toContain('translate:-24px 0');
    expect(read('motion.css')).toContain('translate:24px 0');
    expect(read('motion.css')).toContain('prefers-reduced-motion:reduce');
    expect(read('ambient-scene.css')).toContain('transform-origin:50% 100%');
    expect(read('ambient-scene.css')).toContain('animation-play-state:paused');
  });
});
