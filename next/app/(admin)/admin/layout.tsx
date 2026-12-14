import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Admin', robots: { index: false, follow: false } };

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link href="https://fonts.googleapis.com/css2?family=Gloock&family=Inter:wght@300;400;500;600&family=Orbitron:wght@700&display=swap" rel="stylesheet" />
      </head>
      <body style={{ margin: 0, background: 'linear-gradient(rgba(10,10,10,.9),rgba(10,10,10,.94)) , url(/admin-bg.jpg) center/cover fixed #111', color: '#e8e8e8', fontFamily: "Inter, system-ui, sans-serif" }}>{children}</body>
    </html>
  );
}
