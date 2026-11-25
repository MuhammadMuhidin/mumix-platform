-- Explicit activation only after photo replacement and visual review.
INSERT INTO "ThemeAvailability" ("themeId","active") VALUES ('minangkala',false)
ON CONFLICT ("themeId") DO NOTHING;
