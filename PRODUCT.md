# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary: small and mid-sized businesses and NGOs worldwide. The buyer is usually the person who keeps the numbers: a founder doing their own accounts, a finance or operations lead, a programme officer reporting to donors. Sector buyers (hospitals and clinics, schools and colleges, churches and ministries) are an important secondary audience. They arrive tired of rebuilding the same spreadsheet and want something that works the same day.

## Product Purpose

TrueWorks Ventures sells ready-made business systems as downloadable files: Excel / Google Sheets templates, financial models, KPI dashboards, trackers and business books. The buyer pays once, downloads instantly and is using their own numbers that day. Success is a visitor finding the system for their job, trusting it enough to buy, and coming back for the next one.

## Positioning

Built by a small team that does this work, not a template marketplace: each system is tested on real data before release, ships with a written guide and video walkthrough, and gets free updates for 12 months. One payment, no subscription.

## Operating Context

- Files open in Microsoft Excel and Google Sheets.
- Payment via Pesapal: Mobile Money, Airtel Money, Visa, Mastercard.
- Licence keys are issued per purchase; a 4-day refund window applies.
- Free lead-magnet templates by sector (Hospital KPI Dashboard, NGO Grant Tracker, School Fee Manager, SME Cash-Flow Planner) collected via email.
- Catalogue, categories, books and reviews are live data from Convex.

## Capabilities and Constraints

- Next.js 16 App Router, Tailwind v4, framer-motion; Convex backend.
- Home page must keep: hero slider (sector slides), featured products, books, shop by industry, how it works, founder note, why TrueWorks, product showcase, testimonials (featured approved reviews only), comparison, free resource capture, final CTA, JSON-LD and metadata.
- Store routes: `/store`, `/store?category=…`, `/store?type=book`, `/store/[slug]`; `/about`, `/contact`.

## Brand Commitments

- Name: TrueWorks Ventures. Logo files in `public/images/logo-*.svg` are kept.
- Voice: plain English, direct, human; no hype or AI-sounding copy.
- The user chose (2026-12-01) to replace the home page's visual world; the navy + gold / Segoe UI look is no longer binding for the home page.

## Evidence on Hand

- Stats confirmed by the owner (2026-12-01): 1,200+ organizations served, 8,400+ templates downloaded, 30+ countries reached, 99% customer satisfaction.
- Founded 2018 in Kampala, Uganda; registered in Uganda.
- Founder photo: `public/images/founder-gerald-muwonge.jpg` (Gerald Muwonge); quote "Better systems make better organizations. That's the whole game."
- Hero imagery: `public/images/hero/hero-1..4.png`; `public/images/templates/trueworks-templates-hero.png`; book covers in `public/images/books/`.
- Testimonials come only from approved, featured reviews; never invent quotes, ratings or customer names.

## Product Principles

1. Show the actual system working before asking for money.
2. Every claim on the page is one the owner can stand behind.
3. Same-day usefulness beats feature counts.
4. Speak to the person doing the work, not to a procurement committee.
