// Production static file server for the built frontend (dist/). `vite preview` (Vite's own
// previous "start" command here) is documented as a local-preview convenience, not a production
// server - it doesn't gzip/brotli responses and sends `Cache-Control: no-cache` on every file,
// including the content-hashed JS/CSS Vite already builds specifically so they *can* be cached
// forever. This server does both properly: hashed assets under /assets get a far-future immutable
// cache (a new deploy always produces new filenames, so there's no staleness risk), and every
// response is compressed.
//
// It also does two SEO jobs no static file server can: generates /sitemap.xml live from real
// product data (so it's never stale the way a build-time file would be), and, for a product page
// specifically, injects that exact product's own title/description/photo/JSON-LD into the HTML
// before sending it - the one piece of this app that genuinely needs to run server-side, since
// link-preview crawlers (WhatsApp, Facebook, Bing, ...) read the raw HTML response and never
// execute the client-side React app that would otherwise set these per product.
import express from 'express';
import compression from 'compression';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.join(__dirname, 'dist');
const indexHtmlTemplate = fs.readFileSync(path.join(distDir, 'index.html'), 'utf-8');

// Same env var api.ts reads client-side (VITE_API_BASE_URL) - a plain Node process can read any
// env var regardless of its "VITE_" prefix, that prefix just also happens to be what tells Vite to
// expose it to the browser bundle too.
const API_BASE_URL = process.env.VITE_API_BASE_URL || 'https://backend-production-8744.up.railway.app/api';
const SITE_URL = 'https://kuisoko.store';

const app = express();

app.use(compression());

const escapeHtml = (value) =>
  String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

// Replaces an existing `<meta ... content="...">` or `<title>...</title>` tag's value - every tag
// this touches already exists once in the template (see index.html), so a single plain replace is
// enough; nothing here depends on attribute order within the tag.
const setMetaContent = (html, matchAttr, value) =>
  html.replace(new RegExp(`(${matchAttr}=")[^"]*(")`), `$1${escapeHtml(value)}$2`);
const setTitle = (html, value) => html.replace(/<title>[^<]*<\/title>/, `<title>${escapeHtml(value)}</title>`);

// Mirrors Home.tsx's own DEFAULT_HERO_SLIDES[0] - used only when the admin hasn't configured any
// hero images yet, so there's still something sensible to preload.
const DEFAULT_HERO_IMAGE = 'https://images.unsplash.com/photo-1607082348824-0a96f2a4b9da?w=1200&q=80';

// Refreshed on a background timer (below) rather than fetched inside the request handler - an
// earlier version awaited this fetch while handling GET /, which added a real cross-service
// network round trip to every homepage response's TTFB (measured adding ~1.1s to it on
// production). Reading an already-populated in-memory value keeps the request handler itself
// synchronous, at the cost of the homepage being up to a few minutes stale after the admin changes
// the hero images - an acceptable trade since the hero rotation already isn't instantaneous either.
let currentHeroImage = DEFAULT_HERO_IMAGE;

async function refreshHeroImage() {
  try {
    const response = await fetch(`${API_BASE_URL}/site-images/public`);
    if (response.ok) {
      const data = await response.json();
      if (Array.isArray(data.heroImages) && data.heroImages.length > 0) currentHeroImage = data.heroImages[0];
    }
  } catch (err) {
    console.error('homepage: failed to refresh hero image, keeping previous value', err);
  }
}
refreshHeroImage();
setInterval(refreshHeroImage, 5 * 60 * 1000);

// Cached briefly in memory - crawlers re-fetch a sitemap often, and a product catalog doesn't
// change second to second, so there's no reason to hit the backend on every single request.
let sitemapCache = { xml: null, expiresAt: 0 };

async function buildSitemap() {
  const staticUrls = [
    { loc: '/', changefreq: 'daily', priority: '1.0' },
    { loc: '/shop', changefreq: 'daily', priority: '0.9' },
    { loc: '/about', changefreq: 'monthly', priority: '0.5' },
    { loc: '/contact', changefreq: 'monthly', priority: '0.5' },
  ];

  let products = [];
  try {
    const response = await fetch(`${API_BASE_URL}/products`);
    if (response.ok) {
      const data = await response.json();
      products = Array.isArray(data.products) ? data.products : [];
    }
  } catch (err) {
    console.error('sitemap: failed to fetch products, falling back to static pages only', err);
  }

  const urlTags = [
    ...staticUrls.map((u) => `  <url>\n    <loc>${SITE_URL}${u.loc}</loc>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`),
    ...products.map((p) => `  <url>\n    <loc>${SITE_URL}/product/${p.id}</loc>\n    <changefreq>weekly</changefreq>\n    <priority>0.8</priority>\n  </url>`),
  ];

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlTags.join('\n')}\n</urlset>\n`;
}

app.get('/sitemap.xml', async (_req, res) => {
  if (!sitemapCache.xml || Date.now() > sitemapCache.expiresAt) {
    const xml = await buildSitemap();
    sitemapCache = { xml, expiresAt: Date.now() + 60 * 60 * 1000 }; // 1 hour
  }
  res.set('Content-Type', 'application/xml');
  res.send(sitemapCache.xml);
});

// A product's own page: real per-product title/description/photo/structured data, server-rendered
// so every crawler sees it (not just the ones that execute JS) - this is what makes a shared
// product link preview as that product, and lets it show up in search with its own listing
// instead of every product sharing the site's one generic title.
app.get('/product/:id', async (req, res) => {
  try {
    const response = await fetch(`${API_BASE_URL}/products/${req.params.id}`);
    if (!response.ok) throw new Error(`product fetch failed: ${response.status}`);
    const { product } = await response.json();

    const title = `${product.name} - KuISOKO`;
    const description = (product.description || '').trim().slice(0, 200)
      || `Shop ${product.name} on KuISOKO - your marketplace, your way.`;
    const image = product.images?.[0] || `${SITE_URL}/og-image.jpg`;
    const url = `${SITE_URL}/product/${product.id}`;

    const jsonLd = {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: product.name,
      description,
      image: product.images && product.images.length > 0 ? product.images : [image],
      ...(typeof product.price === 'number' ? {
        offers: {
          '@type': 'Offer',
          url,
          priceCurrency: 'RWF',
          price: String(product.price),
          availability: product.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
        },
      } : {}),
      ...(product.reviews > 0 ? {
        aggregateRating: {
          '@type': 'AggregateRating',
          ratingValue: String(product.rating || 0),
          reviewCount: String(product.reviews),
        },
      } : {}),
    };

    let html = indexHtmlTemplate;
    html = setTitle(html, title);
    html = setMetaContent(html, 'name="description" content', description);
    html = setMetaContent(html, 'property="og:type" content', 'product');
    html = setMetaContent(html, 'property="og:url" content', url);
    html = setMetaContent(html, 'property="og:title" content', title);
    html = setMetaContent(html, 'property="og:description" content', description);
    html = setMetaContent(html, 'property="og:image" content', image);
    html = setMetaContent(html, 'name="twitter:title" content', title);
    html = setMetaContent(html, 'name="twitter:description" content', description);
    html = setMetaContent(html, 'name="twitter:image" content', image);
    // The template's og:image:width/height describe og-image.jpg specifically (1200x630) - a
    // product's own photo is whatever size the admin uploaded, so those would just be wrong here
    // rather than merely absent; dropping them is more correct than leaving a stale claim in.
    html = html.replace(/\s*<meta property="og:image:width" content="[^"]*">\n/, '\n');
    html = html.replace(/\s*<meta property="og:image:height" content="[^"]*">\n/, '\n');
    html = html.replace(
      '</head>',
      `  <link rel="canonical" href="${escapeHtml(url)}">\n  <script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>\n</head>`
    );

    res.set('Cache-Control', 'no-cache');
    res.send(html);
  } catch (err) {
    // Unknown product id, or the backend's unreachable - fall back to the plain SPA shell exactly
    // like any other client-side route; React Router's own handling (and the page's own "Product
    // not found" state) takes it from there.
    res.set('Cache-Control', 'no-cache');
    res.sendFile(path.join(distDir, 'index.html'));
  }
});

// The homepage's own LCP element is its hero background image, but the React app only learns its
// URL after mounting and waiting on a client-side GET /site-images/public - Lighthouse measured
// that round trip as ~4s of pure "Load Delay" before the browser even starts downloading the
// image. Preloading it here (fetched/cached server-side, same pattern as the sitemap above) lets
// the browser start that download immediately, in parallel with JS parsing, so by the time React
// sets the real <img> src the file is often already in cache.
app.get('/', (_req, res) => {
  // Inserted right after the viewport meta tag - the very top of <head> - rather than before
  // </head>. A browser's preload scanner reads <head> top-to-bottom as it arrives, so a preload
  // link placed at the *end* of <head> isn't discovered until every render-blocking resource
  // listed earlier (the Google Fonts stylesheet, in this template) has already been requested -
  // on a measured production run, that pushed the actual image request out by ~2.8s. Putting it
  // first means the browser can start fetching the real LCP image before it even requests those.
  const html = indexHtmlTemplate.replace(
    '<meta name="viewport" content="width=device-width, initial-scale=1.0">',
    `<meta name="viewport" content="width=device-width, initial-scale=1.0">\n  <link rel="preload" as="image" href="${escapeHtml(currentHeroImage)}" fetchpriority="high">`
  );
  res.set('Cache-Control', 'no-cache');
  res.send(html);
});

// Vite content-hashes everything under assets/ (e.g. index-DWYaNCJk.js) - safe to cache for a
// year since any change produces a different filename.
app.use('/assets', express.static(path.join(distDir, 'assets'), {
  immutable: true,
  maxAge: '1y',
}));

// Everything else in dist/ (favicon, robots.txt, manifest, bundled marketing images like the hero
// slides and logo, etc.) isn't content-hashed, so a long cache does carry some staleness risk if
// one of these files is ever replaced under the same name - unlike /assets, a cache-busting
// filename change isn't guaranteed here. In practice these are static marketing assets that are
// essentially never edited post-launch, and Lighthouse flagged the previous 1h as leaving real
// savings on the table, so 30 days is the better trade. `index: false` so this doesn't itself
// serve index.html (that's handled explicitly below, where its own no-cache header is set).
app.use(express.static(distDir, { index: false, maxAge: '30d' }));

// SPA fallback - any request that didn't match a real file or one of the routes above (a plain
// client-side route like /shop or /about) serves index.html and lets react-router-dom take over.
// Never cached, so a fresh deploy (which references new hashed asset filenames) is always picked
// up immediately rather than serving a stale index.html that points at assets which no longer
// exist.
app.use((_req, res) => {
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(distDir, 'index.html'));
});

const port = process.env.PORT || 3000;
app.listen(port, '0.0.0.0', () => {
  console.log(`Frontend server listening on port ${port}`);
});
