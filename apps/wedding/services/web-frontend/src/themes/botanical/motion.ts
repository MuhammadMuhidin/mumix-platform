// Single source for the actual viewport reveal targets. Never animate the
// section, its anchor, the gallery dialog, forms, or the fixed navigation.
export const motionRules = [
  { selector: '.invitation-hero-copy > :is(h1,p,button)', name: 'BotanicalCoverReveal' },
  { selector: '#salam > :is(h2,p,blockquote)', name: 'BotanicalGreetingReveal' },
  { selector: '#mempelai > h2', name: 'BotanicalHeadingReveal' },
  { selector: '[data-garden-person="bride"]', name: 'BotanicalBrideReveal' },
  { selector: '[data-garden-person="groom"]', name: 'BotanicalGroomReveal' },
  { selector: '#acara > h2, #acara .experience-events > article, #acara .invitation-countdown', name: 'BotanicalEventReveal' },
  { selector: '#galeri > h2, #galeri .experience-gallery > figure:not(.experience-gallery-video) > button', name: 'BotanicalGalleryReveal' },
  { selector: '#kisah h2, #kisah .experience-story-body', name: 'BotanicalStoryReveal' },
  { selector: '#hadiah > :is(h2,p)', name: 'BotanicalGiftReveal' },
  { selector: '#ucapan > h2, .experience-footer > :is(h2,strong)', name: 'BotanicalClosingReveal' },
] as const;
