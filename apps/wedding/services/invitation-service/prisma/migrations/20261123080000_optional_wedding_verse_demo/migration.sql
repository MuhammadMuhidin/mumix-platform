-- Tambahkan contoh sambutan dan ayat pernikahan hanya pada konten demo yang belum diisi.
-- Seluruh tampilan tetap memakai renderer/kontrak sama dengan undangan live.
UPDATE "ThemePresentation"
SET "demoContent" = "demoContent"
  || CASE
      WHEN NULLIF(btrim(COALESCE("demoContent"->>'welcome', '')), '') IS NULL
        THEN jsonb_build_object('welcome',
          'Dengan hormat, kami mengundang Bapak/Ibu/Saudara/i untuk hadir dan memberikan doa restu pada hari pernikahan kami.')
      ELSE '{}'::jsonb
    END
  || CASE
      WHEN "demoContent" ? 'verse' THEN '{}'::jsonb
      ELSE jsonb_build_object('verse', jsonb_build_object(
        'text', $$وَمِنْ اٰيٰتِهٖٓ اَنْ خَلَقَ لَكُمْ مِّنْ اَنْفُسِكُمْ اَزْوَاجًا لِّتَسْكُنُوْٓا اِلَيْهَا وَجَعَلَ بَيْنَكُمْ مَّوَدَّةً وَّرَحْمَةً ۗاِنَّ فِيْ ذٰلِكَ لَاٰيٰتٍ لِّقَوْمٍ يَّتَفَكَّرُوْنَ$$,
        'translation', 'Makna ayat: Allah menciptakan pasangan agar manusia menemukan ketenteraman, cinta, dan kasih sayang. Hal ini merupakan tanda kebesaran-Nya bagi orang-orang yang berpikir.',
        'source', 'QS. Ar-Rum (30): 21'
      ))
    END
WHERE "themeId" IN ('botanical', 'nocturne', 'velvet-rose', 'puspa-jawa', 'ivory-studio', 'azura');
