# Pustaka 60 Animasi Khas Tema Mumix

Dokumen ini berisi **60 kombinasi CSS** untuk enam tema (masing-masing 10), lengkap dengan `@keyframes`, `transform`, class pemicu ketika elemen terlihat, serta pilihan pengendali DOM. **Seluruh 60 resep sekarang dipasang pada enam tema.** Aktivasi terjadi ketika elemen undangan masuk ke area pandang, dengan satu pengendali React dan `IntersectionObserver`.

Semua label untuk tamu harus berbahasa Indonesia. Nama variabel, class, dan metode tetap dapat menggunakan sintaks teknis.

## Implementasi yang aktif

- `src/themes/motion-presets.ts`: memilih 10 elemen dan efek berbeda per tema.
- `src/themes/theme-motion.tsx`: pengendali DOM terlingkup, menambah `data-gerak` dan class `terlihat` saat elemen masuk layar.
- `src/themes/<id>/motion.css`: 10 keyframes per tema, 60 animasi total.
- Setiap renderer `index.tsx` memasang `ThemeMotion` dan tetap memakai komponen bisnis bersama.
- Animasi hanya berjalan satu kali. JavaScript mati dan mode pengurangan gerak tetap menampilkan konten.

## Cara mengaktifkan hanya ketika elemen terlihat

Tambahkan atribut pada elemen yang memang membutuhkan animasi, bukan pada seluruh DOM:

```tsx
<section id="kisah" data-gerak="fotoTaman">…</section>
```

Gunakan aturan awal berikut agar konten tetap terbaca bila JavaScript mati atau pengunjung memilih mengurangi animasi:

```css
@media (prefers-reduced-motion: no-preference) {
  .invitation[data-animasi-aktif="true"] [data-gerak]:not(.terlihat) {
    opacity: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .invitation [data-gerak] { animation: none !important; opacity: 1 !important; transform: none !important; }
}
```

> Catatan: jangan sembunyikan konten penting lebih lama dari pemuatan awal. Untuk penanda yang muncul di atas layar, jalankan observer langsung setelah komponen terpasang. Jangan memberi animasi reveal berulang pada bidang formulir, input, tombol RSVP, atau elemen yang sedang difokuskan.

## Botanical — taman dan dedaunan

```css
@keyframes kelopakTurun {
  from { opacity:0;transform:translate3d(-12px,-34px,0) rotate(-25deg) scale(.8); }
  to { opacity:1;transform:translate3d(0,0,0) rotate(0) scale(1); }
}
.invitation.botanical [data-gerak="kelopakTurun"].terlihat {
  animation: kelopakTurun 1.2s cubic-bezier(.2,.75,.25,1) both;
}

@keyframes daunBerayun {
  from { opacity:.4;transform:rotate(-16deg) translateY(12px); }
  to { opacity:1;transform:rotate(0) translateY(0); }
}
.invitation.botanical [data-gerak="daunBerayun"].terlihat {
  animation: daunBerayun 1.1s cubic-bezier(.2,.75,.25,1) both;
}

@keyframes bungaMekar {
  from { opacity:0;transform:scale(.55) rotate(-8deg); }
  to { opacity:1;transform:scale(1) rotate(0); }
}
.invitation.botanical [data-gerak="bungaMekar"].terlihat {
  animation: bungaMekar 1.2s cubic-bezier(.2,.75,.25,1) both;
}

@keyframes embunMuncul {
  from { opacity:0;filter:blur(8px);transform:translateY(12px); }
  to { opacity:1;filter:blur(0);transform:translateY(0); }
}
.invitation.botanical [data-gerak="embunMuncul"].terlihat {
  animation: embunMuncul 1s cubic-bezier(.2,.75,.25,1) both;
}

@keyframes sulurMerambat {
  from { opacity:.1;transform:scaleX(.15); }
  to { opacity:1;transform:scaleX(1); }
}
.invitation.botanical [data-gerak="sulurMerambat"].terlihat {
  animation: sulurMerambat 1.4s cubic-bezier(.2,.75,.25,1) both;
}

@keyframes batangBertumbuh {
  from { opacity:0;transform:scaleY(.2); }
  to { opacity:1;transform:scaleY(1); }
}
.invitation.botanical [data-gerak="batangBertumbuh"].terlihat {
  animation: batangBertumbuh 1.2s cubic-bezier(.2,.75,.25,1) both;
}

@keyframes bingkaiBunga {
  from { opacity:0;clip-path:inset(32% round 45%); }
  to { opacity:1;clip-path:inset(0 round 0); }
}
.invitation.botanical [data-gerak="bingkaiBunga"].terlihat {
  animation: bingkaiBunga 1.3s cubic-bezier(.2,.75,.25,1) both;
}

@keyframes fotoTaman {
  from { opacity:0;transform:translateY(36px) rotate(-4deg) scale(.93); }
  to { opacity:1;transform:translateY(0) rotate(0) scale(1); }
}
.invitation.botanical [data-gerak="fotoTaman"].terlihat {
  animation: fotoTaman 1s cubic-bezier(.2,.75,.25,1) both;
}

@keyframes aksenBotani {
  from { opacity:0;transform:translateX(-26px) skewX(-7deg); }
  to { opacity:1;transform:translateX(0) skewX(0); }
}
.invitation.botanical [data-gerak="aksenBotani"].terlihat {
  animation: aksenBotani 900ms cubic-bezier(.2,.75,.25,1) both;
}

@keyframes cahayaTaman {
  from { opacity:0;filter:brightness(.6) saturate(.7);transform:scale(.96); }
  to { opacity:1;filter:brightness(1) saturate(1);transform:scale(1); }
}
.invitation.botanical [data-gerak="cahayaTaman"].terlihat {
  animation: cahayaTaman 1.5s cubic-bezier(.2,.75,.25,1) both;
}

```

Efek dapat dipilih secara selektif sesuai bagian undangan; jangan mengaktifkan seluruh sepuluh animasi secara bersamaan.

## Nocturne — malam gala

```css
@keyframes tiraiMalam {
  from { opacity:.4;clip-path:inset(0 50% 0 50%); }
  to { opacity:1;clip-path:inset(0 0 0 0); }
}
.invitation.nocturne [data-gerak="tiraiMalam"].terlihat {
  animation: tiraiMalam 1.3s cubic-bezier(.2,.75,.25,1) both;
}

@keyframes kilauBintang {
  from { opacity:0;transform:scale(.4) rotate(-30deg);filter:brightness(.7); }
  to { opacity:1;transform:scale(1) rotate(0);filter:brightness(1.4); }
}
.invitation.nocturne [data-gerak="kilauBintang"].terlihat {
  animation: kilauBintang 1.2s cubic-bezier(.2,.75,.25,1) both;
}

@keyframes garisEmas {
  from { opacity:.3;transform:scaleX(.05); }
  to { opacity:1;transform:scaleX(1); }
}
.invitation.nocturne [data-gerak="garisEmas"].terlihat {
  animation: garisEmas 900ms cubic-bezier(.2,.75,.25,1) both;
}

@keyframes monogramGala {
  from { opacity:0;transform:rotateY(65deg) scale(.7); }
  to { opacity:1;transform:rotateY(0) scale(1); }
}
.invitation.nocturne [data-gerak="monogramGala"].terlihat {
  animation: monogramGala 1.3s cubic-bezier(.2,.75,.25,1) both;
}

@keyframes fotoMalam {
  from { opacity:0;transform:scale(1.12);filter:contrast(.8) brightness(.6); }
  to { opacity:1;transform:scale(1);filter:contrast(1) brightness(1); }
}
.invitation.nocturne [data-gerak="fotoMalam"].terlihat {
  animation: fotoMalam 1.5s cubic-bezier(.2,.75,.25,1) both;
}

@keyframes kartuGala {
  from { opacity:0;transform:perspective(900px) rotateX(25deg) translateY(24px); }
  to { opacity:1;transform:perspective(900px) rotateX(0) translateY(0); }
}
.invitation.nocturne [data-gerak="kartuGala"].terlihat {
  animation: kartuGala 1.1s cubic-bezier(.2,.75,.25,1) both;
}

@keyframes judulMalam {
  from { opacity:0;transform:translateY(35px);letter-spacing:.35em; }
  to { opacity:1;transform:translateY(0);letter-spacing:.08em; }
}
.invitation.nocturne [data-gerak="judulMalam"].terlihat {
  animation: judulMalam 1.1s cubic-bezier(.2,.75,.25,1) both;
}

@keyframes sorotPanggung {
  from { opacity:0;transform:scale(.86);filter:blur(12px); }
  to { opacity:1;transform:scale(1);filter:blur(0); }
}
.invitation.nocturne [data-gerak="sorotPanggung"].terlihat {
  animation: sorotPanggung 1.1s cubic-bezier(.2,.75,.25,1) both;
}

@keyframes galeriGelap {
  from { opacity:0;transform:translateX(45px) scale(.94); }
  to { opacity:1;transform:translateX(0) scale(1); }
}
.invitation.nocturne [data-gerak="galeriGelap"].terlihat {
  animation: galeriGelap 1s cubic-bezier(.2,.75,.25,1) both;
}

@keyframes penutupGala {
  from { opacity:0;transform:translateY(28px);filter:blur(5px); }
  to { opacity:1;transform:translateY(0);filter:blur(0); }
}
.invitation.nocturne [data-gerak="penutupGala"].terlihat {
  animation: penutupGala 1.2s cubic-bezier(.2,.75,.25,1) both;
}

```

Efek dapat dipilih secara selektif sesuai bagian undangan; jangan mengaktifkan seluruh sepuluh animasi secara bersamaan.

## Velvet Rose — surat dan mawar

```css
@keyframes segelLilin {
  from { opacity:0;transform:rotate(-35deg) scale(1.4); }
  to { opacity:1;transform:rotate(0) scale(1); }
}
.invitation.velvet-rose [data-gerak="segelLilin"].terlihat {
  animation: segelLilin 900ms cubic-bezier(.2,.75,.25,1) both;
}

@keyframes suratTerbuka {
  from { opacity:.1;transform:perspective(900px) rotateX(-55deg) scale(.92); }
  to { opacity:1;transform:perspective(900px) rotateX(0) scale(1); }
}
.invitation.velvet-rose [data-gerak="suratTerbuka"].terlihat {
  animation: suratTerbuka 1.3s cubic-bezier(.2,.75,.25,1) both;
}

@keyframes polaroidKiri {
  from { opacity:0;transform:translate(-35px,20px) rotate(-13deg); }
  to { opacity:1;transform:translate(0,0) rotate(-3deg); }
}
.invitation.velvet-rose [data-gerak="polaroidKiri"].terlihat {
  animation: polaroidKiri 1.1s cubic-bezier(.2,.75,.25,1) both;
}

@keyframes polaroidKanan {
  from { opacity:0;transform:translate(35px,20px) rotate(13deg); }
  to { opacity:1;transform:translate(0,0) rotate(3deg); }
}
.invitation.velvet-rose [data-gerak="polaroidKanan"].terlihat {
  animation: polaroidKanan 1.1s cubic-bezier(.2,.75,.25,1) both;
}

@keyframes kertasBergeser {
  from { opacity:0;transform:translateY(45px) rotate(4deg); }
  to { opacity:1;transform:translateY(0) rotate(0); }
}
.invitation.velvet-rose [data-gerak="kertasBergeser"].terlihat {
  animation: kertasBergeser 1.2s cubic-bezier(.2,.75,.25,1) both;
}

@keyframes mawarMekar {
  from { opacity:0;transform:scale(.3) rotate(-60deg); }
  to { opacity:1;transform:scale(1) rotate(0); }
}
.invitation.velvet-rose [data-gerak="mawarMekar"].terlihat {
  animation: mawarMekar 1.5s cubic-bezier(.2,.75,.25,1) both;
}

@keyframes tintaTerungkap {
  from { opacity:0;clip-path:inset(0 100% 0 0); }
  to { opacity:1;clip-path:inset(0 0 0 0); }
}
.invitation.velvet-rose [data-gerak="tintaTerungkap"].terlihat {
  animation: tintaTerungkap 1.4s cubic-bezier(.2,.75,.25,1) both;
}

@keyframes kenanganLembut {
  from { opacity:0;filter:blur(11px);transform:translateY(15px); }
  to { opacity:1;filter:blur(0);transform:translateY(0); }
}
.invitation.velvet-rose [data-gerak="kenanganLembut"].terlihat {
  animation: kenanganLembut 1.4s cubic-bezier(.2,.75,.25,1) both;
}

@keyframes amplopMasuk {
  from { opacity:0;transform:translateX(-50px) rotate(-5deg) scale(.9); }
  to { opacity:1;transform:translateX(0) rotate(0) scale(1); }
}
.invitation.velvet-rose [data-gerak="amplopMasuk"].terlihat {
  animation: amplopMasuk 1.1s cubic-bezier(.2,.75,.25,1) both;
}

@keyframes pesanTerbuka {
  from { opacity:0;transform:scaleY(.65) translateY(20px); }
  to { opacity:1;transform:scaleY(1) translateY(0); }
}
.invitation.velvet-rose [data-gerak="pesanTerbuka"].terlihat {
  animation: pesanTerbuka 1s cubic-bezier(.2,.75,.25,1) both;
}

```

Efek dapat dipilih secara selektif sesuai bagian undangan; jangan mengaktifkan seluruh sepuluh animasi secara bersamaan.

## Puspa Jawa — ukiran dan prosesi

```css
@keyframes gununganNaik {
  from { opacity:0;transform:translateY(55px) scale(.8); }
  to { opacity:1;transform:translateY(0) scale(1); }
}
.invitation.puspa-jawa [data-gerak="gununganNaik"].terlihat {
  animation: gununganNaik 1.3s cubic-bezier(.2,.75,.25,1) both;
}

@keyframes ukiranTerbuka {
  from { opacity:0;clip-path:inset(0 50% 0 50%); }
  to { opacity:1;clip-path:inset(0); }
}
.invitation.puspa-jawa [data-gerak="ukiranTerbuka"].terlihat {
  animation: ukiranTerbuka 1.2s cubic-bezier(.2,.75,.25,1) both;
}

@keyframes batikBerjejer {
  from { opacity:0;transform:translateX(-35px) skewX(-9deg); }
  to { opacity:1;transform:translateX(0) skewX(0); }
}
.invitation.puspa-jawa [data-gerak="batikBerjejer"].terlihat {
  animation: batikBerjejer 1.1s cubic-bezier(.2,.75,.25,1) both;
}

@keyframes gapuraTerbuka {
  from { opacity:0;transform:perspective(950px) rotateY(42deg); }
  to { opacity:1;transform:perspective(950px) rotateY(0); }
}
.invitation.puspa-jawa [data-gerak="gapuraTerbuka"].terlihat {
  animation: gapuraTerbuka 1.4s cubic-bezier(.2,.75,.25,1) both;
}

@keyframes kembangMayang {
  from { opacity:0;transform:scale(.6) translateY(25px); }
  to { opacity:1;transform:scale(1) translateY(0); }
}
.invitation.puspa-jawa [data-gerak="kembangMayang"].terlihat {
  animation: kembangMayang 1.2s cubic-bezier(.2,.75,.25,1) both;
}

@keyframes bayanganWayang {
  from { opacity:0;filter:drop-shadow(15px 0 12px #4c301b66);transform:skewX(12deg); }
  to { opacity:1;filter:drop-shadow(2px 4px 5px #4c301b55);transform:skewX(0); }
}
.invitation.puspa-jawa [data-gerak="bayanganWayang"].terlihat {
  animation: bayanganWayang 1.4s cubic-bezier(.2,.75,.25,1) both;
}

@keyframes kainMenari {
  from { opacity:0;transform:rotate(-10deg) translateY(26px); }
  to { opacity:1;transform:rotate(0) translateY(0); }
}
.invitation.puspa-jawa [data-gerak="kainMenari"].terlihat {
  animation: kainMenari 1.1s cubic-bezier(.2,.75,.25,1) both;
}

@keyframes aksaraMuncul {
  from { opacity:0;transform:translateY(24px);filter:blur(4px); }
  to { opacity:1;transform:translateY(0);filter:blur(0); }
}
.invitation.puspa-jawa [data-gerak="aksaraMuncul"].terlihat {
  animation: aksaraMuncul 1s cubic-bezier(.2,.75,.25,1) both;
}

@keyframes cahayaKeemasan {
  from { opacity:0;filter:brightness(.7);transform:scale(.97); }
  to { opacity:1;filter:brightness(1.1);transform:scale(1); }
}
.invitation.puspa-jawa [data-gerak="cahayaKeemasan"].terlihat {
  animation: cahayaKeemasan 1.3s cubic-bezier(.2,.75,.25,1) both;
}

@keyframes prosesiBerjalan {
  from { opacity:0;transform:translateX(-45px) scale(.93); }
  to { opacity:1;transform:translateX(0) scale(1); }
}
.invitation.puspa-jawa [data-gerak="prosesiBerjalan"].terlihat {
  animation: prosesiBerjalan 1.1s cubic-bezier(.2,.75,.25,1) both;
}

```

Efek dapat dipilih secara selektif sesuai bagian undangan; jangan mengaktifkan seluruh sepuluh animasi secara bersamaan.

## Ivory Studio — editorial modern

```css
@keyframes hurufMerapat {
  from { opacity:0;letter-spacing:.6em;transform:translateY(12px); }
  to { opacity:1;letter-spacing:.04em;transform:translateY(0); }
}
.invitation.ivory-studio [data-gerak="hurufMerapat"].terlihat {
  animation: hurufMerapat 1s cubic-bezier(.2,.75,.25,1) both;
}

@keyframes kolomMenyapu {
  from { opacity:0;transform:translateX(60px); }
  to { opacity:1;transform:translateX(0); }
}
.invitation.ivory-studio [data-gerak="kolomMenyapu"].terlihat {
  animation: kolomMenyapu 900ms cubic-bezier(.2,.75,.25,1) both;
}

@keyframes bingkaiBergeser {
  from { opacity:0;transform:translateY(46px) skewY(3deg); }
  to { opacity:1;transform:translateY(0) skewY(0); }
}
.invitation.ivory-studio [data-gerak="bingkaiBergeser"].terlihat {
  animation: bingkaiBergeser 1.1s cubic-bezier(.2,.75,.25,1) both;
}

@keyframes gridMembesar {
  from { opacity:0;transform:scale(.85); }
  to { opacity:1;transform:scale(1); }
}
.invitation.ivory-studio [data-gerak="gridMembesar"].terlihat {
  animation: gridMembesar 850ms cubic-bezier(.2,.75,.25,1) both;
}

@keyframes halamanBerputar {
  from { opacity:0;transform:perspective(1000px) rotateY(-40deg); }
  to { opacity:1;transform:perspective(1000px) rotateY(0); }
}
.invitation.ivory-studio [data-gerak="halamanBerputar"].terlihat {
  animation: halamanBerputar 1s cubic-bezier(.2,.75,.25,1) both;
}

@keyframes ruangTerbuka {
  from { opacity:0;clip-path:inset(0 0 100% 0); }
  to { opacity:1;clip-path:inset(0 0 0 0); }
}
.invitation.ivory-studio [data-gerak="ruangTerbuka"].terlihat {
  animation: ruangTerbuka 950ms cubic-bezier(.2,.75,.25,1) both;
}

@keyframes barisNaik {
  from { opacity:0;transform:translateY(30px); }
  to { opacity:1;transform:translateY(0); }
}
.invitation.ivory-studio [data-gerak="barisNaik"].terlihat {
  animation: barisNaik 700ms cubic-bezier(.2,.75,.25,1) both;
}

@keyframes angkaMuncul {
  from { opacity:0;transform:scale(1.5);filter:blur(4px); }
  to { opacity:1;transform:scale(1);filter:blur(0); }
}
.invitation.ivory-studio [data-gerak="angkaMuncul"].terlihat {
  animation: angkaMuncul 800ms cubic-bezier(.2,.75,.25,1) both;
}

@keyframes fotoEditorial {
  from { opacity:0;clip-path:inset(0 30% 0 30%); }
  to { opacity:1;clip-path:inset(0); }
}
.invitation.ivory-studio [data-gerak="fotoEditorial"].terlihat {
  animation: fotoEditorial 1.1s cubic-bezier(.2,.75,.25,1) both;
}

@keyframes judulTersusun {
  from { opacity:0;letter-spacing:-.15em;transform:translateX(-16px); }
  to { opacity:1;letter-spacing:0;transform:translateX(0); }
}
.invitation.ivory-studio [data-gerak="judulTersusun"].terlihat {
  animation: judulTersusun 900ms cubic-bezier(.2,.75,.25,1) both;
}

```

Efek dapat dipilih secara selektif sesuai bagian undangan; jangan mengaktifkan seluruh sepuluh animasi secara bersamaan.

## Azura — pesisir dan kartu pos

```css
@keyframes ombakMasuk {
  from { opacity:0;transform:translateX(-45px) skewX(-8deg); }
  to { opacity:1;transform:translateX(0) skewX(0); }
}
.invitation.azura [data-gerak="ombakMasuk"].terlihat {
  animation: ombakMasuk 1.3s cubic-bezier(.2,.75,.25,1) both;
}

@keyframes kartuPosTerbang {
  from { opacity:0;transform:translate(42px,35px) rotate(14deg) scale(.8); }
  to { opacity:1;transform:translate(0,0) rotate(-2deg) scale(1); }
}
.invitation.azura [data-gerak="kartuPosTerbang"].terlihat {
  animation: kartuPosTerbang 1.1s cubic-bezier(.2,.75,.25,1) both;
}

@keyframes burungMelintas {
  from { opacity:0;transform:translateX(-80px) translateY(24px) rotate(-10deg); }
  to { opacity:1;transform:translateX(0) translateY(0) rotate(0); }
}
.invitation.azura [data-gerak="burungMelintas"].terlihat {
  animation: burungMelintas 1.5s cubic-bezier(.2,.75,.25,1) both;
}

@keyframes riakMelebar {
  from { opacity:0;transform:scale(.5); }
  to { opacity:1;transform:scale(1); }
}
.invitation.azura [data-gerak="riakMelebar"].terlihat {
  animation: riakMelebar 1.4s cubic-bezier(.2,.75,.25,1) both;
}

@keyframes buihMenyapu {
  from { opacity:0;clip-path:inset(0 100% 0 0); }
  to { opacity:1;clip-path:inset(0); }
}
.invitation.azura [data-gerak="buihMenyapu"].terlihat {
  animation: buihMenyapu 1.2s cubic-bezier(.2,.75,.25,1) both;
}

@keyframes perahuBerlayar {
  from { opacity:0;transform:translateX(-70px) rotate(-5deg); }
  to { opacity:1;transform:translateX(0) rotate(0); }
}
.invitation.azura [data-gerak="perahuBerlayar"].terlihat {
  animation: perahuBerlayar 1.5s cubic-bezier(.2,.75,.25,1) both;
}

@keyframes matahariTerbit {
  from { opacity:0;transform:translateY(55px) scale(.7); }
  to { opacity:1;transform:translateY(0) scale(1); }
}
.invitation.azura [data-gerak="matahariTerbit"].terlihat {
  animation: matahariTerbit 1.4s cubic-bezier(.2,.75,.25,1) both;
}

@keyframes awanMengalun {
  from { opacity:0;transform:translateX(44px);filter:blur(5px); }
  to { opacity:1;transform:translateX(0);filter:blur(0); }
}
.invitation.azura [data-gerak="awanMengalun"].terlihat {
  animation: awanMengalun 1.4s cubic-bezier(.2,.75,.25,1) both;
}

@keyframes albumPesisir {
  from { opacity:0;transform:translateY(35px) rotate(5deg) scale(.9); }
  to { opacity:1;transform:translateY(0) rotate(0) scale(1); }
}
.invitation.azura [data-gerak="albumPesisir"].terlihat {
  animation: albumPesisir 1.1s cubic-bezier(.2,.75,.25,1) both;
}

@keyframes sapaanPantai {
  from { opacity:0;transform:translateY(18px) scale(.96); }
  to { opacity:1;transform:translateY(0) scale(1); }
}
.invitation.azura [data-gerak="sapaanPantai"].terlihat {
  animation: sapaanPantai 950ms cubic-bezier(.2,.75,.25,1) both;
}

```

Efek dapat dipilih secara selektif sesuai bagian undangan; jangan mengaktifkan seluruh sepuluh animasi secara bersamaan.

## Pengendali scroll tanpa pustaka tambahan (disarankan untuk Next.js)

Pasang pada komponen klien yang membungkus konten tema. Gunakan `IntersectionObserver` untuk mengubah class, bukan membongkar struktur HTML yang dikelola React:

```tsx
'use client';
import { useEffect, useRef, type ReactNode } from 'react';

export function PengendaliAnimasi({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (!('IntersectionObserver' in window)) return;
    const tema = root.querySelector<HTMLElement>('.invitation');
    if (!tema) return;
    const items = tema.querySelectorAll<HTMLElement>('[data-gerak]');
    const pengamat = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('terlihat');
        pengamat.unobserve(entry.target);
      }
    }, { threshold: 0.14, rootMargin: '0px 0px -5% 0px' });
    items.forEach((item) => pengamat.observe(item));
    tema.dataset.animasiAktif = 'true';
    return () => { pengamat.disconnect(); delete tema.dataset.animasiAktif; };
  }, []);
  return <div ref={ref}>{children}</div>;
}
```

Pengendali mencari elemen `.invitation` di dalam pembungkus dan memberi atribut `data-animasi-aktif` pada elemen tersebut. Pasang pengendali satu kali di tingkat halaman, bukan pada tiap section.

## Contoh jQuery (alternatif, tidak dipasang pada Next.js)

Contoh ini mengubah class saja, tidak mengubah isi DOM. Paket jQuery **tidak dipasang** pada layanan Next.js ini dan tidak direkomendasikan ditambahkan hanya untuk animasi.

```js
// Mengasumsikan jQuery sudah tersedia di halaman non-React.
const $items = $('.invitation [data-gerak]');
function perbaruiAnimasi() {
  const batas = window.innerHeight * 0.87;
  $items.each(function () {
    if (this.getBoundingClientRect().top < batas) $(this).addClass('terlihat');
  });
}
$(window).on('scroll.tema resize.tema', () => requestAnimationFrame(perbaruiAnimasi));
perbaruiAnimasi();
// Lepaskan ketika halaman dibongkar: $(window).off('.tema');
```

**Larangan pada komponen React:** jangan gunakan `.html()`, `.append()`, `.remove()`, atau animasi jQuery yang mengambil alih style inline elemen milik React. Untuk Next.js gunakan `IntersectionObserver` atau state/hook React; operasi DOM hanya untuk menambah/menghapus class yang dapat dipulihkan ketika komponen unmount.

## Pemeriksaan sebelum aktivasi

1. Uji `pnpm typecheck`, `pnpm lint`, `pnpm test`, dan `pnpm build` dari `services/web-frontend`.
2. Uji enam demo dan undangan langsung di viewport ponsel dan desktop.
3. Uji `prefers-reduced-motion`, fokus keyboard, dan konten tanpa JavaScript.
4. Batasi animasi berat seperti `filter: blur` dan `clip-path` pada sedikit elemen, jangan pada semua gambar sekaligus.
5. Jangan menambah teks bahasa Inggris ke undangan atau label navigasi.
