import { OG_IMAGE } from "@/lib/seo-pages";
import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans, IBM_Plex_Mono, Noto_Nastaliq_Urdu } from "next/font/google";
import "./globals.css";
import { Providers } from "./providers";
import { AppChrome } from "@/components/app-chrome";
import { RegisterServiceWorker } from "@/components/register-service-worker";
import { PhotoFallback } from "@/components/photo-fallback";
import { MetaPixel } from "@/components/meta-pixel";
import { Suspense } from "react";
import { cn } from "@/lib/utils";

const plusJakartaSans = Plus_Jakarta_Sans({
  variable: "--font-plus-jakarta-sans",
  subsets: ["latin"],
});

const ibmPlexMono = IBM_Plex_Mono({
  variable: "--font-ibm-plex-mono",
  weight: ["400", "500", "600"],
  subsets: ["latin"],
});

const notoNastaliqUrdu = Noto_Nastaliq_Urdu({
  variable: "--font-noto-nastaliq-urdu",
  weight: ["400", "700"],
  subsets: ["arabic"],
});

const SITE_URL = "https://karachimartonline.com";
const SITE_DESCRIPTION =
  "Online shopping in Pakistan from verified stores: women's and kids' fashion, home and kitchen, jewellery, beauty and more. Cash on delivery all over Pakistan.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "Karachi Mart Online (KMO) – Online Shopping in Pakistan | Cash on Delivery",
    template: "%s",
  },
  description: SITE_DESCRIPTION,
  applicationName: "Karachi Mart Online",
  openGraph: {
    type: "website",
    siteName: "Karachi Mart Online",
    // no url here: pages that inherit this would all claim to be the home page
    title: "Online Shopping in Pakistan – Karachi Mart Online",
    // short so WhatsApp/Facebook previews don't cut it off
    description: "Fashion, jewellery, home and kitchen in one place. Order online and pay cash on delivery anywhere in Pakistan.",
    locale: "en_PK",
    images: [OG_IMAGE],
  },
  twitter: { card: "summary_large_image" },
  // Set NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION to the Search Console code.
  verification: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION
    ? { google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION }
    : undefined,
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Karachi Mart",
  },
  // Meta Business domain verification (karachimartonline.com)
  other: { "facebook-domain-verification": "s1rv2u7wqixhqk3xon9f14a67c4ioz" },
};

/** Tells Google who runs the site and how to search it (sitelinks search box). */
const SITE_JSON_LD = [
  {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "Karachi Mart Online",
    // what shoppers actually type: "karachi mart", "kmo"
    alternateName: ["Karachi Mart", "KMO", "Karachi Mart Online Pakistan"],
    url: SITE_URL,
    logo: `${SITE_URL}/android-chrome-512x512.png`,
    email: "contact@karachimartonline.com",
    telephone: "+92 371 2104790",
    areaServed: { "@type": "Country", name: "Pakistan" },
    sameAs: [
      "https://www.facebook.com/share/18hwkW51XP/",
      "https://www.instagram.com/karachimartonline/",
      "https://www.tiktok.com/@karachi.mart.online",
    ],
  },
  {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "Karachi Mart Online",
    alternateName: ["Karachi Mart", "KMO"],
    url: SITE_URL,
    potentialAction: {
      "@type": "SearchAction",
      target: `${SITE_URL}/search?q={search_term_string}`,
      "query-input": "required name=search_term_string",
    },
  },
];

export const viewport: Viewport = {
  themeColor: "#4a2266",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={cn(
        "h-full antialiased font-sans",
        plusJakartaSans.variable,
        ibmPlexMono.variable,
        notoNastaliqUrdu.variable,
      )}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col">
        {/* Runs before anything renders so a refresh always opens at the top
            (the browser otherwise restores the old scroll position onto the footer) */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{history.scrollRestoration='manual';if(!location.hash)window.scrollTo(0,0)}catch(e){}",
          }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(SITE_JSON_LD) }}
        />
        <RegisterServiceWorker />
        <PhotoFallback />
        {/* Suspense: it reads the URL's search params (PageView on every route change) */}
        <Suspense fallback={null}>
          <MetaPixel />
        </Suspense>
        <Providers>
          <AppChrome>{children}</AppChrome>
        </Providers>
      </body>
    </html>
  );
}
