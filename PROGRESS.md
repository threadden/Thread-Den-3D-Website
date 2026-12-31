# Progress

- [x] Phase 1: reference study, direction, architecture
- [x] Phase 2: type, colour, navigation, homepage, 3D hero and rail
- [x] Phase 3: listing, search, filters, quick view, product page, 3D viewer, bag, wishlist, lookbook
- [x] Phase 4: database, sign-in, checkout, orders, stock, Razorpay, emails
- [x] Phase 5: admin overview, products, inventory, orders, requests, coupons
- [x] Phase 6: automated tests, desktop and mobile checks

## Needs you
- [ ] Photos of your own clothes for Admin > Lookbook
- [ ] Razorpay test keys and webhook secret
- [ ] Shop latitude and longitude, and a Google Geocoding key, for cash on delivery
- [ ] Name of the grievance officer
- [ ] Meshy API key (Pro plan or higher), then one real generation to judge the quality on your garments
- [ ] SMTP details
- [ ] Production database
- [ ] Real model photography
- [x] Official contact details
- [ ] A legal review of the policy pages

## Ideas for later
- [ ] Edit lookbook hotspots from the admin
- [ ] Refund through the Razorpay API from the order page
- [ ] GST details, if the shop is registered
- [ ] WhatsApp Business account, three approved templates and keys
- [ ] Women's shapes, joggers and caps as built-in garments

## Version 3
- 3D loading rewritten: shared file store, light models for the rail and phones, stall detection, retries, photo fallback, context recovery, drawing only when something moves.
- Thread Den loaders for first visit, 3D, pictures, page changes and colour changes.
- New footer, newsletter messages, official contact details, FAQs, Shipping, Returns and Collections pages.

## Version 4 (full audit)
- 24 issues found and fixed: extra payments and part refunds, stock overwritten by product edits, duplicate orders, rate limits, search, filters after Back, refused parcels, review moderation, slow mail servers, price changes at checkout, security headers and more.
- 19 automated tests, up from 13, covering the serious ones.

## Version 5 (photos to 3D)
- Product form rebuilt around photos with angles, optional colours, chosen sizes, SKUs, purchase price and brand. Nothing is preselected.
- AI 3D models through Meshy: background jobs, real progress, preview, approval per colour, history with credits, free re-fetch after a failed download.
- Shop pages show each colour's own approved model or its photos.
- 37 automated tests, up from 19. Generation is tested against a stand-in for Meshy's API, not the real service.

## Version 5.1 (Meshy confirmed as the 3D service)
- Meshy is the only generation service. The free alternatives were only researched; no code for them was ever added.
- `npm run meshy:check` tests the key without using credits. The README explains the key step by step.
- Fixed: a model cancelled while queued could briefly be filed as failed, because Meshy removes cancelled tasks at once.

## Version 5.2 (homepage showcases)
- The static New arrivals and Best sellers pictures on the homepage are now live showcases: one product at a time, five seconds each.
- Best sellers are the five products with the most pieces in paid orders. New arrivals are the six newest live products. No new tables or columns.
- 42 automated tests, up from 37.

## Version 6 (five showcases, refund policy, cash on delivery by distance)
- Graphic tees, Oversized and Trending now are live showcases too, from categories, tick boxes, paid orders and wishlists.
- General returns and exchanges are gone everywhere. A cancellation and refund policy covers damaged, faulty, wrong, misdescribed and late orders, with a problem report on delivered orders. `/returns` leads to it.
- Cash on delivery only within 5 km, measured on the server from Google's coordinates, checked again when the order is placed.
- Razorpay: one Razorpay order per shop order even for simultaneous requests, and expired orders are checked with Razorpay before they are dropped.
- 56 automated tests, up from 42.

## Version 7 (invoices by email and WhatsApp)
- A numbered PDF invoice for every verified payment, and for cash orders an invoice marked as not paid, then a receipt.
- Sent by email and through the official WhatsApp Cloud API, with the customer's consent. Failures are recorded, tried again and shown in the admin.
- New tables: invoice_counters, invoices, notifications. New column: orders.whatsapp_opt_in.
- GST only when the shop's own details are filled in. "Prices include GST" became "Prices include all taxes".
- 68 automated tests, up from 56.

## Version 7.1
- Calmer footer: small type, thin lines, a small logo instead of the page-wide name.
- `npm run razorpay:check` tells whether Razorpay accepts the keys.
