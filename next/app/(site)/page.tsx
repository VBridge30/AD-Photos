import type { Metadata } from 'next';
import SiteShell from '@/components/SiteShell';
import { BASE } from '@/lib/site';

const T = 'Aashish Deshpande · Photographs';
export const metadata: Metadata = {
  title: T,
  description: 'A collection of photographs by Prof. Aashish Deshpande, in nine chapters: Monochrome with Light and Shadow, The Art of Not Forcing Frames, Macro, Story, Street and Architecture, Abstract, Landscape, Sky Show and UK Drift.',
  alternates: { canonical: BASE },
  openGraph: { type: 'website', title: T, description: 'When a minimalist picks up the camera. A collection of photographs by Prof. Aashish Deshpande.', url: BASE,
    images: [{ url: `${BASE}photos/hero.jpg`, width: 2200, height: 1754 }] },
};

export default function Home() { return <SiteShell />; }
