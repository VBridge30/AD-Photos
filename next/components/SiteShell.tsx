import fs from 'node:fs';
import path from 'node:path';
import Script from 'next/script';
import { getSite } from '@/lib/site';

const body = fs.readFileSync(path.join(process.cwd(), 'content/body.html'), 'utf8');

// Renders the portfolio exactly as the static site did: the original markup, then script.js with server-supplied data.
// The data travels in a data attribute and next/script runs the boot code, because React refuses raw <script> tags in components.
const boot = `(function(){var el=document.getElementById('site-data');window.SITE=JSON.parse(el.dataset.json);window.GALLERY=window.SITE.GALLERY;` +
  `window.IMG={full:function(i){return window.SITE.base+window.SITE.paths[i][0]},thumb:function(i){var p=window.SITE.paths[i];return window.SITE.base+(p[1]||p[0])}};` +
  `var s=document.createElement('script');s.src='/script.js?v=n1';document.body.appendChild(s)})();`;

export default async function SiteShell() {
  const { site } = await getSite();
  return (
    <>
      <div suppressHydrationWarning dangerouslySetInnerHTML={{ __html: body }} />
      <div id="site-data" hidden data-json={JSON.stringify(site)} />
      <Script id="site-boot" strategy="afterInteractive">{boot}</Script>
    </>
  );
}
