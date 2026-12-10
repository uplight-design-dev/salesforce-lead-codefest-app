import type { Metadata } from "next";
import { markOT } from "./fonts";
import "./globals.css";

const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(appUrl),
  title: "Lead Intelligence | Uplight Labs",
  description:
    "Central dashboard for lead health, Salesforce pipeline visibility, and uplight.com engagement.",
  openGraph: {
    title: "Lead Intelligence | Uplight Labs",
    description:
      "Central dashboard for lead health, Salesforce pipeline visibility, and uplight.com engagement.",
    images: [
      {
        url: "/og-image.jpg",
        width: 1200,
        height: 630,
        alt: "Lead Intelligence",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    images: ["/og-image.jpg"],
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <head>
        {/* Flag framed pages before first paint so the sidebar never flashes inside Labs. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{if(window.self!==window.top)document.documentElement.setAttribute('data-embedded','1')}catch(e){document.documentElement.setAttribute('data-embedded','1')}",
          }}
        />
      </head>
      <body className={`${markOT.variable} font-sans`}>{children}</body>
    </html>
  );
}
