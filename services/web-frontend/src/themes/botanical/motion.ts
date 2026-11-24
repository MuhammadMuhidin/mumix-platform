// Aturan motion milik tema ini; tidak ada katalog motion lintas tema.
export const motionRules = [
  { selector: ".invitation-hero-copy > button", name: "kelopakTurun" },
  { selector: ".invitation-hero .eyebrow", name: "daunBerayun" },
  { selector: ".invitation-hero h1", name: "bungaMekar" },
  { selector: ".invitation-hero .recipient", name: "embunMuncul" },
  { selector: ".experience-gift > h2, .experience-guestbook > h2", name: "sulurMerambat" },
  { selector: ".experience-welcome h2, .experience-verse-source", name: "batangBertumbuh" },
  { selector: ".experience-couple .eyebrow", name: "bingkaiBunga" },
  { selector: ".experience-couple h3", name: "fotoTaman" },
  { selector: ".experience-events article", name: "aksenBotani" },
  { selector: ".experience-memories > h2, .experience-story-item .experience-story-moment, .experience-footer strong", name: "cahayaTaman" },
] as const;
