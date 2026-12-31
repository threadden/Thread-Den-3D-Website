# Thread Den

A 3D fashion shop: Next.js 16, React 19, TypeScript, Tailwind 4, Three.js (React Three Fiber), GSAP, Motion, PostgreSQL, Razorpay.

## Run it on your computer

You need [Node.js 20.12 or newer](https://nodejs.org). No database install is needed: without a `DATABASE_URL` the shop uses an embedded Postgres stored in `.data/`.

```bash
npm install
npm run setup     # creates tables, sample products and your admin login (shown once)
npm run dev       # http://localhost:3000   admin: http://localhost:3000/admin
```

For full speed, use `npm run build` and then `npm start`. The dev server is noticeably slower, especially the first time each page opens.

| Command | What it does |
| --- | --- |
| `npm run admin:create -- you@mail.com a-long-password` | Adds an admin or resets one. Stop the server first if you use the embedded database. |
| `npm run db:migrate` | Applies `db/schema.sql` safely (uses `DIRECT_URL` if set, otherwise `DATABASE_URL`) without adding samples |
| `npm run db:seed:catalog` | Adds only missing sample products (by slug) and coupons (by code) without duplicates or overwrites |
| `npm run meshy:check` | Checks the Meshy key and shows your credits. Uses none. |
| `npm run cod:check` | Checks the shop's location settings. Add `-- "street" "city" "state" "PIN"` to measure an address. |
| `npm run razorpay:check` | Checks that Razorpay accepts your keys. Free, creates nothing. |
| `npm run invoice:preview` | Draws three sample PDFs with your current settings. Sends nothing. |
| `npm run whatsapp:check` | Reads your WhatsApp number and templates back from Meta. Free, sends nothing. |
| `npm test` | Pricing rules, stock races, payment tampering, access control, and photo to 3D against a stand-in for Meshy (no credits). Run `npm run build` first. |
| `npm run typecheck` | TypeScript check |

To start over, stop the server, delete `.data/` and run `npm run setup` again.

## Connect your services

Copy `.env.example` to `.env.local`. Every line is explained there. Restart the server after a change.

| Service | Variables | Until you add them |
| --- | --- | --- |
| Supabase PostgreSQL (Vercel) | `DATABASE_URL` (pooler `:6543`), `DIRECT_URL` (CLI `:5432`) | Embedded PGlite database, for local development only |
| Razorpay | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | Online payment is switched off. Without cash on delivery either, nobody can order. |
| Cash on delivery within 5 km | `SHOP_LATITUDE`, `SHOP_LONGITUDE`, `COD_RADIUS_KM`, `GOOGLE_MAPS_API_KEY` | Cash on delivery is off for everyone |
| Email (any SMTP) | `SMTP_*`, `MAIL_FROM` | Emails are listed in Admin > Emails and printed in the terminal, not sent |
| WhatsApp invoices | `WHATSAPP_*` | Customers aren't asked about WhatsApp. Invoices go out by email. |
| GST on invoices | `GSTIN`, `GST_LEGAL_NAME`, `GST_RATES`, `GST_HSN` | Invoices show no GST |
| Meshy (AI 3D from photos) | `MESHY_API_KEY` | Products publish with photos. The admin says that 3D isn't connected and shows the steps. |
| Supabase Storage (Vercel) | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_BUCKET`, `SUPABASE_PRIVATE_BUCKET` | Uploads fail on Vercel until configured; locally uses `.data/` |
| S3-compatible Storage (alternative) | `S3_BUCKET`, `S3_PRIVATE_BUCKET`, `S3_REGION`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_PUBLIC_URL` | Falls back to Supabase Storage or local disk (`DATA_DIR`, default `.data/`) |

### Razorpay test mode

1. In the Razorpay dashboard switch to **Test mode**, open **Account & Settings > API keys** and generate a key. Put both values in `.env.local`.
2. Open **Webhooks**, add `https://<your-site>/api/webhooks/razorpay`, choose a secret, and tick `payment.captured`, `order.paid`, `refund.processed` and `refund.failed`. Put the secret in `RAZORPAY_WEBHOOK_SECRET`. Razorpay can't reach `localhost`, so test the webhook on your deployed site.
3. Run `npm run razorpay:check`, restart the server and place an order. Pay by UPI with `success@razorpay` for a payment that works and `failure@razorpay` for one that fails.

How a payment is trusted: the browser's "success" only starts a check. The server verifies Razorpay's signature, asks Razorpay for the payment, and compares order, currency, status and amount before the order becomes paid. The webhook does the same if the shopper closes the tab. Card and UPI details are entered in Razorpay's window and never reach this server.

If neither message arrives, the server asks Razorpay itself before it lets an unpaid order expire.

Refunds are made in the Razorpay dashboard. The admin shows which orders are due one.

### Invoices

They make and send themselves. **Admin > Invoices** lists them; each order page shows what was sent and has buttons to send it again.

- **Online:** the moment Razorpay's payment is verified on the server, the order gets its invoice, by email and, if the customer asked for it, on WhatsApp.
- **Cash on delivery:** the invoice goes out with the order and says that it is not paid. When you mark the order as delivered, which means you have the cash, the customer gets a payment receipt.
- **Numbers** look like `TD/26-27/00001` and start again each financial year (April to March). The number is given in the same database step that records the payment, so an order can't have two and none is skipped.
- **Files** are kept in your private S3 bucket (`S3_PRIVATE_BUCKET`), your private Supabase bucket (`SUPABASE_PRIVATE_BUCKET`), or `DATA_DIR/invoices` (default `.data/invoices`), never at a public address. Customers open theirs through their own order link or account.
- **Failed messages** are tried again after 5 minutes, 30 minutes and 3 hours when that can help. After that, or when it can't, the admin shows the reason and a button. Have a scheduler call `/api/cron/sweep`, so this also works after a restart.
- Orders from before this version get an invoice when you press **Create invoice** on the order. Nothing is sent to those customers by itself.

An invoice never changes afterwards. If you are registered for GST and refund an order, ask your accountant about a credit note: the shop doesn't make those.

**Email.** Any SMTP service works. With Gmail, turn on 2-step verification, create an app password and use `smtp.gmail.com`, port `587`, your address as `SMTP_USER` and the app password as `SMTP_PASS`.

**GST.** Leave `GSTIN` empty if you are not registered. If you are, fill in the four lines in `.env.local` together with your accountant, then run `npm run invoice:preview` and show them the result. Prices already contain the tax, so it is worked out of them. Delivery is taxed at the highest rate in the order. If something is filled in wrongly, payments keep working, but no invoice is made and the admin says why.

### WhatsApp invoices

This uses Meta's official WhatsApp Business Cloud API directly. Meta charges for every delivered message, plus GST: look up "utility" messages to India on its [price page](https://whatsappbusiness.com/products/platform-pricing).

1. Create a business portfolio at [business.facebook.com](https://business.facebook.com), then an app at [developers.facebook.com](https://developers.facebook.com) with the WhatsApp product. Meta gives you a free test number that can write to a few numbers you register: start with that.
2. For the real shop, add a phone number that you own and can receive a code on. A number that is already used in WhatsApp can't be added as it is. Use a separate number, or ask Meta's sign-up about "coexistence" if you want to keep the WhatsApp Business app on it. Add a payment method, and complete business verification when Meta asks for it.
3. In **Business settings > System users** create a system user, give it your app and WhatsApp account, and generate a token that doesn't expire, with `whatsapp_business_messaging` and `whatsapp_business_management`. Put it in `WHATSAPP_TOKEN`. The temporary token on the app page stops working within a day.
4. Copy the phone number ID, the WhatsApp Business account ID and the app secret into `.env.local`. Make up a long random `WHATSAPP_VERIFY_TOKEN`.
5. In **WhatsApp Manager > Message templates** create these three. Category **Utility**, language **English**, header **Media > Document** (upload `invoice-sample.pdf` from `npm run invoice:preview` as the example). Meta has to approve them.

`thread_den_invoice`

```
Hello {{1}}!

Thank you for shopping with THREAD DEN.

Your payment has been successfully received.

Order ID: {{2}}
Amount paid: ₹{{3}}

Your invoice is attached for your reference.

Thank you for choosing THREAD DEN!
```

`thread_den_invoice_cod`

```
Hello {{1}}!

Thank you for shopping with THREAD DEN. Your order is confirmed.

Order ID: {{2}}
To pay in cash on delivery: ₹{{3}}

Your invoice is attached. You will get a receipt once you have paid.

Thank you for choosing THREAD DEN!
```

`thread_den_receipt`

```
Hello {{1}}!

We have received your cash payment.

Order ID: {{2}}
Amount paid: ₹{{3}}

Your receipt is attached.

Thank you for choosing THREAD DEN!
```

6. In the app, open **WhatsApp > Configuration**, add the webhook `https://<your-site>/api/webhooks/whatsapp` with your verify token, and subscribe to `messages`. This is how the shop learns that a message was delivered. Meta can't reach `localhost`, so do this on the deployed site.
7. Restart the server and run `npm run whatsapp:check`.

WhatsApp only allows messages to people who agreed, so checkout has a box for it, not ticked in advance. Someone who answers STOP gets no more. The statuses mean what they say: **Handed to WhatsApp** is accepted, not delivered; **sent**, **delivered** and **read** appear only when WhatsApp reports them.

### Cash on delivery within 5 km

1. In Google Maps, find your exact shop, right-click it and click the two numbers to copy them. In `.env.local` put the first in `SHOP_LATITUDE` and the second in `SHOP_LONGITUDE`.
2. In [Google Cloud](https://console.cloud.google.com) create a project, enable only the **Geocoding API**, create a key and restrict it to that API. Google may ask for a billing account. Its price list for India shows 70,000 free lookups a month, and the shop stops itself at 1,000 a day. Put the key in `GOOGLE_MAPS_API_KEY`.
3. Run `npm run cod:check`, open the link it prints and make sure the pin is on your shop. Restart the server.

How it decides: the server sends the typed address to Google, measures the straight-line distance (Haversine) and offers cash up to and including 5 km. A match that is partial, has another PIN code, or only finds the town or the PIN area is not good enough, and neither is a neighbourhood that crosses the line. Those customers pay online. The same check runs again on the server when the order is placed, so changing the page doesn't help. The code is in `src/lib/distance.ts` and `src/lib/cod.ts`.

## Add your own products

**Admin > Products > Add product.** Nothing is chosen for you: no colour, no size, no stock.

1. Enter the name, category and prices. The purchase price is only ever shown to admins.
2. Add photos and say what each one shows. The first photo is the main one. One photo is enough to publish.
3. Choose the sizes you bought and enter the stock of each. SKUs are made for you unless you type your own.
4. Only if the product has several colours, press **This product has colours**. Each colour has its own name, code, photos, sizes, stock, SKUs and 3D model.
5. Press **Publish**, or **Save draft and continue to 3D** first.

### The five showcases on the homepage

They fill themselves; there is nothing to edit by hand. The rules are in `src/lib/showcase.ts`, the moving part is `src/components/home/showcase.tsx`.

| Showcase | What it shows |
| --- | --- |
| New arrivals | The six newest active products |
| Best sellers | Up to five products with the most pieces in paid orders. Until the first paid order it is called **Our picks** and shows featured products. |
| Graphic tees | Active, in-stock products in the category T-shirts with **Graphic tees** ticked, newest first, up to eight |
| Oversized | Active, in-stock clothing with **Oversized** ticked, newest first, up to eight |
| Trending now | Products bought or saved to a wishlist in the last 30 days, with this week's orders counting double. Below three such products it is called **Worth a look** and new products fill it up. |

An online order counts once it is paid, a cash on delivery order once you mark it delivered. Cancelled, returned, unpaid and refunded orders never count. Changes to orders show up within a minute, changes to products at once.

### 3D models from your photos

1. Connect Meshy, once:
    - On [meshy.ai](https://www.meshy.ai) choose the Pro plan or higher (their API needs it) and create an API key in the API settings.
    - Open `.env.local`, in the same folder as `package.json`. If it doesn't exist, copy `.env.example` and name the copy `.env.local`.
    - Put the key after the equals sign, without spaces or quotes: `MESHY_API_KEY=your-key`. Leave `MESHY_MODEL` empty. Save the file.
    - Run `npm run meshy:check`. It shows your credit balance and uses no credits.
    - Restart the shop: press Ctrl + C, then `npm run dev`. On a hosted site, add the same variable in the host's settings and deploy again.
    - Never share the key, put it in the code or commit `.env.local`. If it leaks, delete it on meshy.ai and create a new one.
2. On a saved product press **Generate 3D model**. Only this button sends photos and uses credits. Up to four photos are used, named angles first; close-ups are left out.
3. You can leave the page. When it's finished, compare the model with your photos from every side and in different light. If it faces the wrong way, turn it and press **Make this view the front**.
4. **Approve**, **reject**, **regenerate**, **upload a replacement** or **use original images instead**. Customers see a model only after you approve it, and only for the colour it was made for.

Good photos: the whole garment, front and back at least and the sides if you can, on a hanger, mannequin or flat, plain background, even light, no people, at least 1000 pixels wide.

Know its limits: the result is an approximation, not a scan. Parts the photos don't show are guessed, small text in prints can blur, and cloth looks stiffer than it is. The product page says that the view was made by AI and always offers the photos.

What it costs: Meshy lists 30 credits for a textured model made from several photos. The admin shows your balance, and the history shows the credits Meshy reported for each model. Failed models aren't charged. If a finished model can't be downloaded or saved, **Fetch it again** uses no more credits.

How it works: the server sends the photos, follows the job in the background, checks that the file opens, compresses it and stores it with your other files. One colour can have one running job. A job ends as ready or failed, at the latest after 75 minutes. If the server restarts, opening the product or `/api/cron/sweep` picks the job up. The code is in `src/lib/model3d`; `provider.ts` describes what another service would have to offer.

### Garments the shop draws itself

For blanks you print on, open **Other ways to show it in 3D** and choose a built-in garment (T-shirt, tank, long sleeve, crewneck, hoodie, tote). Upload the print as a PNG with a transparent background, set its size and position, and press **Make photos from the 3D garment**. Prints are single-ink: the ink colour comes from each colour.

### Your own 3D models

Use this for shoes, caps, or a scan of a real garment.

- Format: `.glb` (glTF 2.0 binary), textures embedded, Y up. The shop centres and scales it.
- Upload it for one colour in the 3D section (it is compressed for you), or one for every colour under **Other ways to show it in 3D**. In that case name the cloth material `fabric` so it takes each colour's code; otherwise products with several colours show photos.
- Aim for under 3 MB and 60,000 triangles. To compress:

```bash
npx gltf-transform optimize input.glb output.glb --compress meshopt --texture-compress webp --texture-size 2048
```

Draco compression isn't supported; use meshopt as above.

### Lookbook
Open **Admin > Lookbook** and choose **Add a look**. Upload a photo, tap each garment to place a plus, choose its product, give the look a title and publish. Names and prices always come from the product.

- Visitors see the nine sample pictures until you publish your first look. From then on, only your own looks are shown.
- The first look opens the lookbook and is the campaign picture on the homepage. The next two hang below it there. Change the order with **Earlier** and **Later**.
- Looks with the same **Chapter** are shown together.
- A plus whose product is hidden or deleted disappears for visitors. The admin tells you which look it was on.
- Before your first look, a sample picture also disappears as soon as one of the products in it is hidden or deleted.

The samples live in `public/media/editorial` and `public/media/campaign`, and are described in `src/lib/looks.ts`.

## Put it online

The shop is a normal Node server. Any host that runs one works, such as Railway, Render or a VPS.

1. Create a PostgreSQL database and copy its connection string (`DATABASE_URL`).
2. Configure persistent file storage before deploying:
   - **Recommended (Railway / multi-instance):** S3-compatible object storage (Cloudflare R2, AWS S3, Backblaze B2, MinIO, or Railway Object Storage). Set `S3_BUCKET`, `S3_PRIVATE_BUCKET` (separate private bucket for invoices and untouched originals — never expose publicly), `S3_REGION`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, and `S3_PUBLIC_URL` (public base URL for `S3_BUCKET` only). If `S3_PUBLIC_URL` is unset, public uploads are streamed securely via `/uploads/<name>`.
   - **Alternative (Supabase):** set `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_BUCKET`, and `SUPABASE_PRIVATE_BUCKET`.
   - **Alternative (Railway Persistent Volume):** attach a Railway Volume to the service (e.g. mounted at `/data`) and set `DATA_DIR=/data`. Without a persistent volume or object storage, Railway discards local `.data/` files on restart/redeploy.
3. Set the environment variables, including `NEXT_PUBLIC_SITE_URL=https://your-domain`. It is read at build time, so set it before building. Set `TRUSTED_PROXIES=1` (or the exact proxy hop count) on Railway.
4. Build command: `npm ci && npm run build` (uses `package-lock.json`). Start command on Railway: set `PORT=3000` with `npm start`, **or** override the start command to `npx next start -H 0.0.0.0 -p $PORT` (or `HOSTNAME=0.0.0.0 node .next/standalone/server.js` when using `output: "standalone"`).
5. Health check path: `/api/health` (checks database connectivity and returns `200 {"ok":true}` without exposing secrets).
6. Run `npm run db:migrate` (safe to re-run; creates `order_refunds` and all tables without overwriting data) or `npm run setup` once with the production `DATABASE_URL` and a strong `ADMIN_PASSWORD`.
7. **Custom domain:** Add your domain in **Railway Service > Settings > Networking > Custom Domain**, create the CNAME (or root ALIAS/ANAME) DNS record Railway displays, wait for Railway's automatic HTTPS certificate, then rebuild with `NEXT_PUBLIC_SITE_URL=https://your-domain` and point Razorpay's webhook to `https://your-domain/api/webhooks/razorpay`.
8. **Cron job:** Schedule `GET https://your-domain/api/cron/sweep` every 10 minutes with header `Authorization: Bearer <CRON_SECRET>` (Railway Cron service running `curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://your-domain/api/cron/sweep`).

**Vercel** also works, with Supabase for both database (use the transaction pooler string) and storage. Vercel limits a request to about 4.5 MB. Photos are sent one by one and made smaller first, so they fit; a GLB you upload has to stay under that. Vercel also stops background work after a few minutes, so set up the sweep above.

Unpaid online orders release their stock after 30 minutes. This happens whenever someone checks out, an admin opens orders, or the scheduled `/api/cron/sweep` runs.

### Before you open for business

- `src/lib/config.ts`: check the business details and shipping fee, and fill in `grievanceOfficer`.
- Ask an accountant whether you need GST registration before you sell to other states, and set up the invoice lines in `.env.local` if so.
- Replace the sample catalogue. Names, prices, fabric weights and stock are examples.
- Have the privacy, terms and cancellation and refund pages checked. They are starting drafts, not legal advice.
- Switch Razorpay to live keys and set the live webhook.

## Where things are

```
db/schema.sql            database schema
src/app/(shop)           storefront pages        src/app/admin     admin pages
src/app/api              endpoints               src/app/actions   account and admin actions
src/components/three     cotton shader, cloth movement and window light (cloth.ts), garment, studio
src/components/home      intro, 3D stage and rail, story
src/components/product   3D viewer, tiles, filters, buy box, reviews
src/lib                  auth, orders, pricing, payments, email, storage, shop rules
src/db/catalog.json      sample products
public/models            garments (GLB)          public/prints     print artwork
pipeline/                how the garments, prints and pictures were made
tests/                   automated tests
```

### How the garments were made

`pipeline/` cuts flat patterns, sews them and drapes them with a small cloth solver (`cloth.c`), once on a hanger and once on an invisible body. `finish.py` adds hems, pocket, cords, label and shading and writes the GLB. Pictures are rendered in Blender from the same models. You only need this to make a new garment shape: it needs Python 3.13, gcc, and `pip install bpy numpy scipy shapely pillow cairocffi potracer playwright contourpy`.

### Accessibility and slow devices

- Reduced-motion settings turn off the intro, pinned scrolling, floating and swaying.
- Phones get a lighter 3D setup: soft wall shadows and window light, but no shadow map. Every device lowers sharpness by itself if frames drop. Without WebGL, or with data saver on, the shop shows photos, says so, and offers a button to try 3D.
- Garment models load after the first view, and the homepage loads each shape once however many colours use it.

## How the 3D view loads

- The photo is always there first. Computers bring in 3D by themselves. Phones load it when someone taps **View in 3D**, and the homepage rail loads once someone scrolls to it.
- Every 3D view ends as ready or as photos, never stuck: files are tried three times, 15 silent seconds or 45 in total counts as failed, and a lost graphics context is rebuilt up to twice (`src/components/three/live.ts`).
- Technical details go to the browser console with the prefix `[3D]`. Customers only see the Thread Den loader.
- To force a mode while testing, run `sessionStorage.setItem("td-3d", "off")` in the console and reload. `"lite"` and `"full"` work too. Remove the item to go back to automatic.
- After changing anything in `public/models`, `public/prints` or `public/textures`, run `npm run assets`. It makes the light copies and updates file versions, so returning visitors get the new files.

## Business details

Phone, email, address, Instagram, delivery fee and grievance officer are in `src/lib/config.ts`. The footer, contact page, policies, emails and search-engine data all read from there.

## Customer Reviews (QR Feedback Card)

Customers can leave feedback without creating an account at **`/reviews`** (permanent QR destination once deployed: `https://<your-custom-domain>/reviews`).

- **Guest purchase verification:** Customers enter their name, order number, and the email or mobile number used on the order, then pick the purchased product from the catalog. `POST /api/reviews` verifies the order, contact (constant-time comparison), eligibility (blocks unpaid, cancelled, returned, or refunded orders), and purchased product inside a locked transaction. No order details or customer contact info are ever exposed in public responses.
- **Approval workflow:** Every new review (guest or signed-in) is saved with `status = 'pending'`. Only **Approved** reviews appear on product pages and count toward average ratings and counts.
- **Admin moderation:** Manage reviews in **Admin > Customer Reviews** (`/admin/reviews`), with live pending count badge, status filters (`All`, `Pending`, `Approved`, `Rejected`), and server-authorized **Approve**, **Reject**, and dialog-confirmed **Delete** actions logged in `review_audit_logs`.
- **Database migration:** Run `npm run db:migrate` after updating. It safely adds moderation/guest columns (`status`, `guest_name`, `order_id`, `order_number`, `guest_contact_hash`, `moderated_by`, `moderated_at`, `updated_at`), makes `user_id` nullable for guest reviews, adds a unique index per `(product_id, order_id)`, and creates `review_audit_logs` without overwriting or auto-publishing existing reviews.
- **Duplicate & spam protection:** One review per `(product_id, order_id)` is enforced at the DB level (`409` on duplicate), plus a hidden honeypot field and rate limiting per IP and per order number.

## Database (Local & Railway PostgreSQL)

- **Technology:** PostgreSQL managed with **Drizzle ORM** (`src/db/schema.ts`) and an idempotent SQL schema (`db/schema.sql`). There is no separate `drizzle.config.ts` or migration folder — `npm run db:migrate` applies `db/schema.sql` safely in place.
- **Local / preview mode:** When `DATABASE_URL` is unset (and not running on Vercel or Railway without `PGLITE_DIR`), the app automatically uses embedded **PGlite** (`@electric-sql/pglite`) stored in `.data/postgres`. It is strictly for development and preview — never production.
- **Railway PostgreSQL setup:**
  1. Open your Thread Den project in [Railway](https://railway.app).
  2. Click **+ New > Database > Add PostgreSQL** and wait for provisioning to turn green.
  3. Open your **web service > Variables** and add a reference variable matching your PostgreSQL service name (usually `Postgres`):
     ```env
     DATABASE_URL=${{Postgres.DATABASE_URL}}
     ```
  4. Optional tuning: `PG_POOL_MAX` (default `8`, range `1–50`) and `DATABASE_CA` (PEM certificate for strict TLS verification against external managed Postgres). Private `.railway.internal` hosts skip TLS automatically unless `sslmode=` is set in the URL.
  5. Connection timeouts (`10s` connect, `30s` idle, `15s` query) and idle client error handling are built into `src/db/index.ts`.
  6. Never commit real credentials or place them in `.env.example`. `.env` and `.env.local` are excluded via `.gitignore`.
- **Migrations & schema updates:**
  ```bash
  npm run db:migrate   # applies db/schema.sql safely (keeps all existing data)
  npm run setup        # migrates + seeds empty catalog + creates initial admin if none exists
  ```
  All statements in `db/schema.sql` are idempotent (`create table if not exists`, `add column if not exists`, `create index if not exists`) and never drop tables or overwrite orders/customers.
- **Health check:** `GET /api/health` runs `SELECT 1` against the configured database and returns `200 {"ok":true}` when healthy or `503 {"ok":false}` when unreachable (with `Cache-Control: no-store`, never exposing credentials or internals).
- **Backup & restore:**
  - **Railway backups:** Enable scheduled backups/snapshots inside your Railway PostgreSQL service settings.
  - **Manual backup:**
    ```bash
    pg_dump --format=custom --no-owner --no-privileges "$DATABASE_PUBLIC_URL" -f thread-den-backup.dump
    ```
  - **Manual restore (into a target empty/staging DB first to verify):**
    ```bash
    pg_restore --no-owner --no-privileges --clean --if-exists -d "$TARGET_DATABASE_URL" thread-den-backup.dump
    ```
- **Troubleshooting:**
  - *"Set DATABASE_URL: the embedded database only works locally..."* → You deployed to Railway/Vercel without setting `DATABASE_URL`. Add `${{Postgres.DATABASE_URL}}` and redeploy.
  - *Connection timeout / `503` on `/api/health`* → Verify the Postgres service is running, the reference name matches `${{<ServiceName>.DATABASE_URL}}`, and firewall/private networking is enabled.
  - *SSL error on external Postgres* → Add `?sslmode=require` to `DATABASE_URL` or set `DATABASE_CA` to your provider's CA certificate.
  - *Local PGlite lock error* → Stop `npm run dev` before running `npm run db:migrate` or `npm run admin:create` against `.data/postgres`.

## Vercel + Supabase Setup (Recommended)

- **Database URLs (server-only):**
  - `DATABASE_URL` (runtime on Vercel): Supabase **Transaction Pooler** URI (`*.pooler.supabase.com:6543`, `?sslmode=require`). `pg` uses unnamed parameterized queries by default, so it works safely with transaction pooling. Pool max defaults automatically to `1` per Vercel function on port `6543`.
  - `DIRECT_URL` (CLI migrations only): Supabase **Session / Direct** URI (port `5432`). Used automatically by `npm run db:migrate`, `npm run db:seed:catalog`, and `npm run admin:create` when present.
- **Storage buckets (server-only, no `NEXT_PUBLIC_` vars needed):**
  - Create a **Public** bucket named `thread-den` (`SUPABASE_BUCKET=thread-den`) for product photos & GLB models.
  - Create a separate **Private** bucket named `thread-den-private` (`SUPABASE_PRIVATE_BUCKET=thread-den-private`) for customer invoices and untouched originals. Never reuse the public bucket name for private files.
  - Set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` as server-only Vercel environment variables (never expose the service role key to the browser).
- **Safe migration & catalog seeding (never overwrites existing data):**
  ```bash
  # 1. Create/update all 27 tables, indexes, constraints & RLS (idempotent, preserves all existing rows)
  npm run db:migrate

  # 2. Add only missing sample products (by slug) and coupons (by code) — zero duplicates, zero overwrites
  npm run db:seed:catalog

  # 3. Create/reset your admin login
  npm run admin:create -- you@domain.com "<strong-password-10+-chars>"
  ```
- **Scheduled sweep on Vercel:** Call `GET https://<your-domain>/api/cron/sweep` with `Authorization: Bearer <CRON_SECRET>`. Vercel Hobby allows cron once per day; for every-10-minute sweeps, use an external scheduler (cron-job.org / GitHub Actions / Upstash QStash) or Vercel Pro Cron.

## Going live

1. Run the shop behind a host's proxy (Vercel, Railway, Render, nginx). Set `TRUSTED_PROXIES` if there is more than one, or rate limits can't tell visitors apart.
2. Set `DATABASE_URL` and run `npm run db:migrate`. Run it again after every update: it adds what is new (including `order_refunds`, `reviews` moderation columns, and `review_audit_logs`) and keeps your data.
3. Configure persistent storage (`S3_*` with a separate `S3_PRIVATE_BUCKET`, Supabase Storage, or a mounted Railway Volume via `DATA_DIR`).
4. Add the Razorpay **test** keys and webhook secret, subscribe to `payment.captured`, `order.paid`, `refund.processed`, and `refund.failed`, and make a paid, a failed, a partially refunded, and a fully refunded test order on the deployed site before switching to live keys.
5. Add SMTP details. Customers then get order emails, and the shop's inbox gets new orders, messages, pending review alerts, and problem reports.
6. Have a scheduler call `/api/cron/sweep` every 10 minutes, so unpaid orders give their stock back, unfinished 3D models carry on and failed invoice messages are tried again, even when no one is browsing.
