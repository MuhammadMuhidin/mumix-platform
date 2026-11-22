// Aturan motion milik tema ini; tidak ada katalog motion lintas tema.
export const motionRules = [
  { selector: ".invitation-hero h1", name: "ombakMasuk" },
  { selector: ".experience-gallery figure:nth-child(odd)", name: "kartuPosTerbang" },
  { selector: ".experience-nav a", name: "burungMelintas" },
  { selector: ".experience-welcome h2", name: "riakMelebar" },
  { selector: ".experience-ceremony h2", name: "buihMenyapu" },
  { selector: ".experience-events article", name: "perahuBerlayar" },
  { selector: ".invitation-hero .postmark", name: "matahariTerbit" },
  { selector: ".invitation-hero .experience-tagline", name: "awanMengalun" },
  { selector: ".experience-gallery figure:nth-child(even)", name: "albumPesisir" },
  { selector: ".experience-footer strong", name: "sapaanPantai" },
] as const;
