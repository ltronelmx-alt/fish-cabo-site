# CCK vacation-rental exit popup — REMOVED (do not restore)

**Status: removed on 2026-12-01 at the owner's request (PR #23, merge commit 99257ae).**
This file used to say "keep in all future deployments". That instruction is **withdrawn**.

## What the owner decided (2026-12-01)
- The Cabo Casita Keeper **popup** (exit/menu-tap modal) is removed from the whole site.
- `src/components/CckExitPopup.astro` and `public/media/cck/cck-popup-approved.webp` were deleted; `src/layouts/Base.astro` no longer imports or renders it.
- The **Cabo Casita Keeper block on /contact, next to the contact form, stays** (owner, 2026-12-01: "remet le à côté du formulaire de contact — je parlais seulement du pop-up"). It is rendered by `src/components/OriginalPage.astro` (slug `contact`, image `public/media/cck/cck-contact-glossy-logo.webp`) and must be preserved.

## Rules for any developer or agent (Claude, ChatGPT, other)
- Do **not** re-create, restore or re-enable the CCK popup, in any form (timer, exit intent, menu tap, after contact success).
- Do **not** remove the /contact CCK block.
- Any change to either requires a new explicit written instruction from the owner.
