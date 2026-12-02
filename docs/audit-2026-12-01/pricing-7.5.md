# Card payment provision 7.5 % — corrected formula (owner, 2026-12-01 17:51)

**Rule.** The online card deposit is grossed up so that the owner keeps his **full net deposit** under an assumed proportional processing cost of 7.5 % (an internal assumption, **not** Stripe's official rate):

    card deposit charged online = ceil(net deposit / 0.925)        (whole USD, integer arithmetic in basis points)
    provision                   = card deposit − net deposit
    card price                  = balance in cash + card deposit  = base price + provision
    balance in cash             = base price − net deposit          (unchanged)
    Wise                        = base price, deposit = net deposit (no provision)

Owner's required examples: 100 → 109 · 200 → 217 · 300 → 325 · 400 → 433 · 500 → 541 · 1,000 → 1,082.
Boat #3, 8 h: Wise $800 · card $817 · paid online $217 · balance in cash $600.

The first version (14:00–17:50, branch only, never in production) used ceil(7.5 % × deposit) (100 → 108). It did not preserve the net deposit after a 7.5 % cost (108 × 0.925 = 99.90). It has been replaced everywhere: display (/book-now), checkout (Stripe amount), backend (pricing.ts is the single source; core/admin/emails use it), owner emails and admin. The chatbot shows no amounts. PayPal is unchanged and stays disabled.

## All 19 combinations

| Boat | Hours | Base / Wise price | Net deposit | Card deposit charged online = ceil(net / 0.925) | Provision | Card price (Stripe, Apple Pay, Google Pay) | Balance in cash (unchanged) | Net deposit after an assumed 7.5 % cost |
|---|---|---|---|---|---|---|---|---|
| #1 | 6 h | $350 | $100 | $109 | $9 | $359 | $250 | $100.83 |
| #2 | 6 h | $550 | $200 | $217 | $17 | $567 | $350 | $200.73 |
| #2 | 8 h | $600 | $200 | $217 | $17 | $617 | $400 | $200.73 |
| #3 | 6 h | $680 | $200 | $217 | $17 | $697 | $480 | $200.73 |
| #3 | 8 h | $800 | $200 | $217 | $17 | $817 | $600 | $200.73 |
| #4 | 6 h | $640 | $200 | $217 | $17 | $657 | $440 | $200.73 |
| #4 | 8 h | $800 | $200 | $217 | $17 | $817 | $600 | $200.73 |
| #5 | 6 h | $1,500 | $300 | $325 | $25 | $1,525 | $1,200 | $300.63 |
| #5 | 8 h | $1,800 | $300 | $325 | $25 | $1,825 | $1,500 | $300.63 |
| #6 | 6 h | $1,400 | $400 | $433 | $33 | $1,433 | $1,000 | $400.53 |
| #6 | 8 h | $1,600 | $400 | $433 | $33 | $1,633 | $1,200 | $400.53 |
| #7 | 6 h | $1,600 | $400 | $433 | $33 | $1,633 | $1,200 | $400.53 |
| #7 | 8 h | $1,900 | $400 | $433 | $33 | $1,933 | $1,500 | $400.53 |
| #8 | 6 h | $2,700 | $500 | $541 | $41 | $2,741 | $2,200 | $500.43 |
| #8 | 8 h | $3,000 | $500 | $541 | $41 | $3,041 | $2,500 | $500.43 |
| #9 | 6 h | $3,000 | $500 | $541 | $41 | $3,041 | $2,500 | $500.43 |
| #9 | 8 h | $3,500 | $500 | $541 | $41 | $3,541 | $3,000 | $500.43 |
| #10 | 6 h | $4,500 | $1000 | $1,082 | $82 | $4,582 | $3,500 | $1000.85 |
| #10 | 8 h | $5,000 | $1000 | $1,082 | $82 | $5,082 | $4,000 | $1000.85 |
"Public" amounts stay unchanged: "From $350" / "From $600" (base prices) and the $–$$$$ scale.
