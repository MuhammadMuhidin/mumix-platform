# MUMIX brand system

Nama publik: Kas, Resto, Reservasi; identifier CSS, artwork dan komponen tetap `cash`, `order`, `booking`. Kos, Laundry dan Absen wajib mengikuti canonical artifacts yang sama setelah implementasi.
Canonical header stylesheet: brand.css. Run python3 design-system/sync-brand.py after changes; --check detects drift. Copies are committed to keep each product's Docker context independent. Logo is 40px, radius 12px; height 60/72px minimum on mobile/desktop; accent is local to header. Existing navigation, account controls, access policies and guest screen flows remain product-specific. No cross-product runtime dependency. Verify widths 320/390/1440px, keyboard focus, print and reduced motion before production.

### Product storefront navigation and accent
Kas, Resto and Reservasi use the same synced `store-nav.jsx`: Beranda, Paket, Masuk (Dashboard for a validated session), with shared icon paths and floating mobile dock (44rem breakpoint). Keep navigation only here; package cards retain their purchase action. The canonical brand CSS defines Kas blue (#245BC2), Resto emerald (#14654C), Reservasi purple (#7856B8). Do not use brand accents in place of semantic error/success colors.

### Subscription cards
`subscription-card.jsx` and `subscription.css` are canonical presentation for Kas, Resto and Reservasi. Sync and check using the same sync-brand.py command. Cards use a single column up to 760px, a rectangular 11px-radius CTA, product accent and a keyboard-accessible feature dialog. Product pages own amounts, discounts, plan eligibility, details and WhatsApp URLs; missing contact renders an explicitly disabled action, never a guessed number. Verify 320/390/760/1440px, keyboard and long descriptions.

### Authenticated dashboard shell
Canonical dashboard-shell.jsx and dashboard.css synchronize the desktop top horizontal tabs (wrapping on narrow desktops), mobile edge-aligned modal drawer, profile menu, typography, spacing and UI foundations to all three products. Callers own permissions, navigation, account actions and content. No cross-product runtime dependency. Verify all roles at 320/390/1440px, keyboard navigation, logout, expired access and printing.

The ecosystem landing uses the same canonical header and mobile dock, with the neutral MUMIX platform mark and Beranda / Produk / Tentang links instead of product-specific package and account actions. No platform login is introduced.

### Skeleton loading
Canonical `landing-skeleton.jsx` and `landing-skeleton.css` are synced to Kas, Resto and Reservasi. The product home route uses the canonical layout: two cards, neutral blocks, pulse animation, and a one-column grid at 44rem. The shared component owns its spacing independently of the product main wrapper. Internal loading layouts stay unchanged. Canonical `page-skeleton.jsx` and `skeleton.css` are synced to Kas, Resto and Reservasi. Each page segment has a route loading boundary; choose the variant matching its content. Client-fetched views reuse the same placeholder only while waiting for initial data. Skeletons contain no private data or interactive controls, respect reduced motion and never add artificial loading delays.

### Onboarding pelanggan
Canonical `onboarding.jsx` and `onboarding.css` are synchronized to Kas, Resto and Reservasi. Onboarding is computed from authenticated tenant data, shown only to active customers/owners and automatically hidden when all required steps are complete. Optional steps do not gate progress or any existing business action. No checklist persistence, shared tenant database or new runtime dependency.

### Static landing loading
The Astro landing serves complete HTML; do not obscure its copy, navigation or inline SVG previews with a page-wide loader. The catalogue uses inline SVG previews without a media-loading script or artificial delay.

### Kata sandi
`secure-password-field.jsx` disinkronkan ke tiga produk melalui `sync-brand.py`. Tombol tampil/sembunyi tersedia pada login dan penggantian kata sandi; kredensial sementara dibuat hanya di server dengan CSPRNG 32 byte dan tidak disimpan di localStorage. Validasi, masa berlaku, hash dan sesi tetap milik backend produk masing-masing.

`issued-credential.jsx` menampilkan kredensial yang baru diterbitkan server, tersamarkan secara default, dapat disalin dan ditutup. Jangan simpan di storage browser, URL atau log.

### Public home scroll reveal
Canonical `scroll-reveal.mjs` and `scroll-reveal.css` use a one-shot IntersectionObserver fade-up (550ms, 22px). Opt in with `data-reveal` or `data-reveal-group` on an existing card container; grouped children use an 80ms stagger. The synced React adapter and Astro external module keep existing markup structure and independent Docker contexts. Content remains visible without JavaScript, observer support, or with reduced motion; already-visible content is never hidden. No changes to wording, layout, hero illustration motion, or business logic. Run `python3 design-system/sync-brand.py --check` to detect drift.

### Login
`login-shell.jsx` adalah sumber kanonis struktur kartu, heading, ikon, serta pesan status login. Adapter produk mempertahankan endpoint, validasi identitas lama, dan routing. Pending login memakai label `Memproses…`. `sync-brand.py --check` menolak drift salinan.

### Pagination
`pagination-controls.jsx` dan `pagination.css` menetapkan label, geometri, disabled state, dan responsive wrapping untuk navigasi hasil. Adapter produk tetap menentukan jumlah halaman, count, filter dan cara mengambil data. Salinan diperiksa `sync-brand.py --check`.

### Account forms and standard dialogs
Shared password change card and email status present the same messages, while backend session behavior stays product-specific. Standard modal heading, page title and control geometry are defined in dashboard.css; specialized business dialogs keep their existing dimensions and semantics.
