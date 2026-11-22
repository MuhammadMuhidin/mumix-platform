# Mumix Store — Enam Pengalaman Tema Mandiri

Setiap tema memiliki modul renderer dan stylesheet CSS terisolasi di `services/web-frontend/src/themes/<theme-id>/`.
Kontrak undangan, pengiriman RSVP/ucapan, media BFF, dan countdown tetap shared.

| Tema | Art direction | Opening | Navigasi | Pengalaman galeri dan cerita |
|---|---|---|---|---|
| Botanical | Taman organik | Floral frame dan bloom | Salam → mempelai → acara | Arch portraits, botanical gallery |
| Nocturne | Gala malam | Gold monogram dan curtain | Chapter I–IV sticky | Hero film still dan agenda formal |
| Velvet Rose | Surat cinta | Wax seal dan unfold | Surat → kisah → hari bahagia | Polaroid collage, letters |
| Puspa Jawa | Heritage Jawa | Gunungan dan framed reveal | Pambuka → penganten → adicara | Symmetric procession, batik-inspired frame |
| Ivory Studio | Editorial | Magazine edition dan slide | Numbered editorial chapters | Asymmetric photo grid |
| Azura | Travel postcard | Postmark dan sail | Welcome → itinerary → postcards | Travel album, itinerary cards |

## Prioritas dan quality gates
1. Isolasi renderer dan style setiap tema, tanpa duplikasi fitur bisnis.
2. Identitas komposisi, layout, tipografi, cerita, galeri, dan navigasi.
3. Interaksi pembuka serta transisi khas tema, dengan reduced-motion.
4. Verifikasi identitas visual, deep link ke ucapan, demo dan live, serta aksesibilitas.
5. Jalankan lint, typecheck, test, build dan visual regression di desktop/mobile sebelum merge.

**Batasan:** CSS motion harus menghormati `prefers-reduced-motion`; media harus tetap dari BFF; guestbook/RSVP memakai alur backend asli, bukan implementasi tema khusus. Tidak menambahkan autoplay audio atau aset berat.
