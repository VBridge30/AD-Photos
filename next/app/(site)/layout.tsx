import fs from 'node:fs';
import path from 'node:path';
import type { Metadata } from 'next';
import { BASE } from '@/lib/site';

const early = fs.readFileSync(path.join(process.cwd(), 'content/early.js'), 'utf8');

export const metadata: Metadata = {
  metadataBase: new URL(BASE),
  other: { 'theme-color': '#0b0b0b' },
  twitter: { card: 'summary_large_image' },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="icon" href={"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%230b0b0b'/%3E%3Ccircle cx='32' cy='32' r='15' fill='none' stroke='%2300b4ff' stroke-width='5'/%3E%3Ccircle cx='32' cy='32' r='5' fill='%2300b4ff'/%3E%3C/svg%3E"} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,300;0,500;1,300;1,500&family=Inter:wght@300;400;500;800&family=Orbitron:wght@700&display=swap" rel="stylesheet" />
        <script dangerouslySetInnerHTML={{ __html: early }} />
        <link rel="preload" as="image" href="/photos/hero.jpg" fetchPriority="high" />
        <link rel="stylesheet" href="/style.css?v=n1" />
      </head>
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
