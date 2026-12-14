import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import SiteShell from '@/components/SiteShell';
import { BASE, getSite } from '@/lib/site';

// The portfolio navigates with full page loads (script.js), so skip instant-navigation validation.
export const instant = false;

// URLs stay identical to the old site: /ukdrift.html, /macro.html, ...
const slugOf = (page: string) => (page.endsWith('.html') ? page.slice(0, -5) : null);

export async function generateStaticParams() {
  const { albums } = await getSite();
  return albums.map((a) => ({ page: `${a.slug}.html` }));
}

export async function generateMetadata({ params }: { params: Promise<{ page: string }> }): Promise<Metadata> {
  const slug = slugOf((await params).page);
  const a = (await getSite()).albums.find((x) => x.slug === slug);
  if (!a) return {};
  const title = `${a.title} · Aashish Deshpande`;
  const url = `${BASE}${a.slug}.html`;
  const img = a.og_image_path ? { url: BASE + a.og_image_path, width: 1200, height: 630 } : { url: `${BASE}photos/hero.jpg`, width: 2200, height: 1754 };
  return { title, description: a.description, alternates: { canonical: url },
    openGraph: { type: 'website', title, description: a.description, url, images: [img] } };
}

export default async function AlbumPage({ params }: { params: Promise<{ page: string }> }) {
  const slug = slugOf((await params).page);
  if (!(await getSite()).albums.some((x) => x.slug === slug)) notFound();
  return <SiteShell />;
}
