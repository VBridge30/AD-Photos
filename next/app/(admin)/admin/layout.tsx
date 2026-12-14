import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Admin', robots: { index: false, follow: false } };

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, background: 'linear-gradient(rgba(10,10,10,.9),rgba(10,10,10,.94)) , url(/admin-bg.jpg) center/cover fixed #111', color: '#e8e8e8', fontFamily: 'system-ui, sans-serif' }}>{children}</body>
    </html>
  );
}
