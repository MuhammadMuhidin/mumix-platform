// Aturan motion milik tema ini; tidak ada katalog motion lintas tema.
export const motionRules = [
  { selector: ".invitation-hero-copy > button", name: "kelopakTurun" },
  { selector: ".invitation-hero .eyebrow", name: "daunBerayun" },
  { selector: ".invitation-hero h1", name: "bungaMekar" },
  { selector: ".invitation-hero .recipient", name: "embunMuncul" },
  { selector: ".experience-nav a", name: "sulurMerambat" },
  { selector: ".experience-welcome h2", name: "batangBertumbuh" },
  { selector: ".experience-couple article", name: "bingkaiBunga" },
  { selector: ".experience-couple img", name: "fotoTaman" },
  { selector: ".experience-events article", name: "aksenBotani" },
  { selector: ".experience-gallery figure:not(.experience-gallery-video), .experience-footer strong", name: "cahayaTaman" },
] as const;
