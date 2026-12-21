# ZERO Official Store — Security Notes

## Current safeguards
- Customer-facing order creation is handled by the authenticated `create-order` Edge Function.
- The server derives product prices from the active catalogue; the browser does not submit a trusted price.
- Order creation requires an authenticated user, validates required player-detail fields, and uses a per-user idempotency key.
- Customer order and membership reads are scoped to the signed-in user in the browser and protected by Supabase Row Level Security policies.
- Dynamic catalogue labels and order-history content are inserted with DOM text APIs rather than HTML string interpolation.
- Asynchronous profile, order, and catalogue requests use load tokens to prevent stale responses from overwriting newer account or screen state.
- Payment-related Edge Functions currently reject payment creation/verification with a temporary disabled response.
- Vercel response headers include MIME sniffing protection, frame denial, a strict referrer policy, and disabled camera/microphone/geolocation permissions.

## Important deployment limitations
- These changes are maintained on the `jarvis/security-audit-2026-12-21` branch. They are not production changes until reviewed and merged.
- A Content Security Policy is not yet configured. The current page uses inline scripts, inline styles, and inline event handlers; adding a restrictive policy before refactoring those would break core interactions.
- The browser contains only the Supabase publishable/anon key. Never put a Supabase service-role key, Razorpay secret, or other private credential in `index.html` or any public repository file.
- The ZERO support chat is a scripted demonstration, not a connected AI agent or ticketing system.
- Membership PLUS/VIP billing and loyalty progression are previews; do not advertise them as active paid benefits.
- No supplier integration is configured. Orders can be created as pending records, but automatic game-credit fulfilment is not available.
- Payments are intentionally disabled. Do not re-enable payment functions until a verified provider flow, webhook/signature validation, refund handling, and supplier fulfilment are tested end-to-end.

## Pre-production checklist
1. Review and merge the security branch only after testing the preview deployment.
2. Refactor inline event handlers and inline script/style blocks, then introduce a tested Content Security Policy.
3. Confirm Supabase RLS and minimum grants in the live project; keep service-role credentials server-side only.
4. Enable leaked-password protection if available in the Supabase Auth settings.
5. Connect a legitimate supplier and verify SKU mapping, pricing, fulfilment status callbacks, retries, and refund/reversal handling.
6. Complete Razorpay test-mode checkout, webhook verification, duplicate webhook handling, and failure/refund tests before enabling payments.
7. Connect a real support backend and clearly identify any automated assistant to customers.
8. Test Google OAuth redirect URLs, mobile layout, order creation, account switching, and order-history access using separate test accounts.
