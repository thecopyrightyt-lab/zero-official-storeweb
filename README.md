# ZERO Official Store

A gaming top-up storefront prototype with three sections: Hot, Store, and Profile.

## Project status
- Front end: preview/prototype.
- Catalogue: reads active products from Supabase `product_catalog`.
- Authentication: Supabase Google OAuth.
- Orders: authenticated pending-order creation through the `create-order` Edge Function; customer history reads are scoped to the signed-in account.
- Payments: intentionally disabled.
- Supplier fulfilment: not connected.
- ZERO Support: scripted demo only; no live AI or ticket system.
- ZERO PLUS / VIP: membership concepts only; subscription billing and rewards are not active.

## Development
The site is a static front end: `index.html`, `styles.css`, `auth.js`, `app.js`, and `zero-logo.png`. Vercel response headers and Content Security Policy are configured in `vercel.json`.

The browser uses the Supabase publishable/anon key. Never add a service-role key or payment secret to frontend files or commit private credentials.

## Security and release readiness
See [SECURITY.md](SECURITY.md) for implemented safeguards, known limitations, and the pre-production checklist.

Changes on `jarvis/security-audit-2026-12-21` are not live until reviewed and merged. Do not enable payments or promise automatic top-ups until a supplier and the complete payment/fulfilment workflow have been verified.
