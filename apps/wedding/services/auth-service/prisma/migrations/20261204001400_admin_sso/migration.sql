CREATE TABLE "AdminSsoBinding" (
  "userId" UUID NOT NULL PRIMARY KEY REFERENCES "User"("id") ON DELETE RESTRICT,
  "issuer" TEXT NOT NULL CHECK ("issuer" = 'https://auth.mumix.biz.id/realms/mumix-admin'),
  "subject" TEXT NOT NULL CHECK (length("subject") BETWEEN 1 AND 255),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("issuer", "subject")
);
REVOKE ALL ON "AdminSsoBinding" FROM PUBLIC;
