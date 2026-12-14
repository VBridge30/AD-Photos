import type { MetadataRoute } from 'next';
import { BASE, getSite } from '@/lib/site';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { albums } = await getSite();
  return [{ url: BASE }, ...albums.map((a) => ({ url: `${BASE}${a.slug}.html` }))];
}
