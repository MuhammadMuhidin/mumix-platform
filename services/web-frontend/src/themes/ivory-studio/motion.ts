// Aturan motion milik tema ini; tidak ada katalog motion lintas tema.
export const motionRules = [
  { selector: ".invitation-hero h1", name: "hurufMerapat" },
  { selector: ".experience-nav a", name: "kolomMenyapu" },
  { selector: ".experience-couple article", name: "bingkaiBergeser" },
  { selector: ".experience-gallery figure:nth-child(even)", name: "gridMembesar" },
  { selector: ".experience-gallery figure:nth-child(odd)", name: "halamanBerputar" },
  { selector: ".invitation-hero .issue", name: "ruangTerbuka" },
  { selector: ".experience-welcome h2", name: "barisNaik" },
  { selector: ".experience-events .eyebrow", name: "angkaMuncul" },
  { selector: ".experience-couple img", name: "fotoEditorial" },
  { selector: ".experience-footer strong", name: "judulTersusun" },
] as const;
