# Web frontend

The Next.js App Router is the only public ingress. Its Server Actions and route handlers call auth, order, invitation, and media services over their private network. Auth sessions stay in an HttpOnly cookie. The browser cart stores theme IDs locally and checkout opens WhatsApp.

Set `ADMIN_WA` to the international phone number using digits only. Configure the same `MEDIA_DELIVERY_TOKEN` on the frontend, invitation service, and media API. If the ingress always overwrites `X-Real-IP`, enable `TRUST_INGRESS_REAL_IP` and configure `INVITATION_TRUST_PROXY` to trust the BFF's internal address or CIDR for per-guest rate limiting.

The theme registry lives in `src/themes`. Keep the order service's `ORDER_THEME_IDS` allowlist in sync when deploying changes to the registry. For the browser test setup, see [tests/e2e](../../tests/e2e/README.md).
