import type { Metadata } from "next";
import dynamic from "next/dynamic";
import Hero from "@/components/home/hero";
import StatsBand from "@/components/home/stats-band";
import { serializeJsonLd } from "@/lib/json-ld";
import { archivo } from "@/components/home/catalog/font";

// Revalidate the homepage every 5 minutes to improve TTFB
export const revalidate = 300;

const FeaturedProducts = dynamic(() => import("@/components/home/featured-products"));
const BooksShowcase = dynamic(() => import("@/components/home/books-showcase"));
const ShopByIndustry = dynamic(() => import("@/components/home/shop-by-industry"));
const WhyTrueWorks = dynamic(() => import("@/components/home/why-trueworks"));
const HowItWorks = dynamic(() => import("@/components/home/how-it-works"));
const FounderNote = dynamic(() => import("@/components/home/founder-note"));
const ProductShowcase = dynamic(() => import("@/components/home/product-showcase"));
const Testimonials = dynamic(() => import("@/components/home/testimonials"));
const Comparison = dynamic(() => import("@/components/home/comparison"));
const FreeResource = dynamic(() => import("@/components/home/free-resource"));
const FinalCTA = dynamic(() => import("@/components/home/final-cta"));

export const metadata: Metadata = {
  title: "TrueWorks Ventures - Business Operating Systems for Global organizations",
  description:
    "Premium Excel templates, financial models, dashboards and business systems - purpose-built for hospitals, NGOs, churches, schools and growing businesses across the Globe. Instant download, mobile money accepted.",
  keywords: [
    "Business Operating Systems",
    "Excel templates",
    "financial models",
    "KPI dashboards",
    "hospital management templates",
    "NGO management tools",
    "church management systems",
    "school administration templates",
    "business automation",
    "downloadable templates",
  ],
  openGraph: {
    title: "TrueWorks Ventures - Business Operating Systems for Global organizations",
    description:
      "Premium Excel templates, financial models, dashboards and business systems for hospitals, NGOs, churches, schools and growing businesses across the Globe.",
    url: "https://trueworksgroup.com",
    images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "TrueWorks Ventures" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "TrueWorks Ventures - Business Operating Systems for Global organizations",
    description: "Premium Excel templates, financial models, dashboards and business systems for hospitals, NGOs, churches, schools and growing businesses.",
    images: ["/opengraph-image"],
  },
  alternates: {
    canonical: "https://trueworksgroup.com",
  },
};

export default function HomePage() {
  const websiteJsonLd = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "TrueWorks Ventures",
    url: "https://trueworksgroup.com",
    description:
      "Premium Excel templates, financial models, dashboards and business systems for hospitals, NGOs, churches, schools and growing businesses.",
    potentialAction: {
      "@type": "SearchAction",
      target: "https://trueworksgroup.com/store?q={search_term_string}",
      "query-input": "required name=search_term_string",
    },
  };

  return (
    <div className={`${archivo.variable} catalog`}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(websiteJsonLd) }}
      />
      <Hero />
      <StatsBand />
      <FeaturedProducts />
      <ShopByIndustry />
      <HowItWorks />
      <BooksShowcase />
      <FounderNote />
      <WhyTrueWorks />
      <ProductShowcase />
      <Testimonials />
      <Comparison />
      <FreeResource />
      <FinalCTA />
    </div>
  );
}

