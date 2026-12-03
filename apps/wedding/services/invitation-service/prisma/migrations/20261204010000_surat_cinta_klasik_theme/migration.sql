INSERT INTO "ThemePresentation" ("themeId", "displayOrder", "name", "code", "category", "description",
  "originalPrice", "price", "labels", "demoContent", "demoMedia", "demoWishes")
SELECT 'surat-cinta-klasik', 10, 'Surat Cinta Klasik', 'MX-010', 'Klasik',
  'Undangan bergaya cetak pada kertas gading, dengan tinta burgundi dan foto berbingkai lengkung.',
  149000, 75000,
  "labels" || '{"eventsHeading":"Detail Acara","guestRsvpNo":"Berhalangan"}'::jsonb,
  ("demoContent" - 'bridePhoto' - 'groomPhoto') || '{
    "bride": "Alya",
    "groom": "Luthfi",
    "gift": {"bank":"","holder":"","account":""},
    "events": [
      {"title":"Akad Nikah","date":"2027-02-14","time":"09:00","venue":"Jakarta","address":"Jakarta Pusat","mapsUrl":"https://www.google.com/maps/search/?api=1&query=Jakarta+Pusat"},
      {"title":"Resepsi","date":"2027-02-14","time":"11:00","venue":"Jakarta","address":"Jakarta Pusat","mapsUrl":"https://www.google.com/maps/search/?api=1&query=Jakarta+Pusat"}
    ],
    "coverPhoto": "606f8c13-26ae-4c23-8f08-48b4878b97cc",
    "media": [
      {"id":"606f8c13-26ae-4c23-8f08-48b4878b97cc","kind":"PHOTO"},
      {"id":"b62c54a4-ced0-48f0-b987-d2662b50efd4","kind":"PHOTO"}
    ]
  }'::jsonb,
  jsonb_build_object(
    '606f8c13-26ae-4c23-8f08-48b4878b97cc', '/storefront/surat-cinta-klasik-cover.webp?v=1',
    'b62c54a4-ced0-48f0-b987-d2662b50efd4', '/storefront/surat-cinta-klasik-gallery.webp?v=1'
  ),
  "demoWishes"
FROM "ThemePresentation" WHERE "themeId" = 'ivory-studio'
ON CONFLICT ("themeId") DO NOTHING;
