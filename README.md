# SendCart

A mobile storefront for Nigerian vendors who sell on WhatsApp and Instagram. A vendor lists products, shares one link, and buyers send an itemised order straight to the vendor's WhatsApp, then pay by direct bank transfer. SendCart never holds the money.

**Live:** [sendcart.vercel.app](https://sendcart.vercel.app) · **Example store:** [sendcart.vercel.app/s/sendcart](https://sendcart.vercel.app/s/sendcart)

<img src="docs/screenshot.png" alt="SendCart example store on a phone" width="320">

## Status

**In progress, not yet used by a real vendor.** I ran a buyer-side audit of my own app and I'm fixing what it found, such as stock checks that could be bypassed across product options. The seller dashboard has not been fully tested yet.

## What it does

- Mobile product catalogue with Naira prices, product options and stock counts
- Cart and checkout that sends an itemised order message to the vendor on WhatsApp
- Vendor dashboard for products, delivery zones and bank details
- Order records with statuses

## Tech

React, TypeScript, TanStack Start, Tailwind CSS, Supabase (database and sign-in), Drizzle migrations. Deployed on Vercel.

## Run it locally

You need Node.js and a Supabase project.

```sh
git clone https://github.com/favouradudu/Send-Cart
cd Send-Cart
npm install
npm run dev
```

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (and the non-`VITE_` versions) in `.env` to your own Supabase project, then apply the SQL in `drizzle/migrations/` to it.

Other commands: `npm run build`, `npm run lint`, `npm test`.
