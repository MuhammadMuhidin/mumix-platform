-- Keep displayed and crossed-out prices consistent, including direct database writes.
ALTER TABLE "ThemePresentation" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "ThemePresentation" ADD CONSTRAINT "ThemePresentation_price_check"
  CHECK ("price" >= 0 AND "originalPrice" > "price" AND "version" >= 1);
