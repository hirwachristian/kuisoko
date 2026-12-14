// Production static file server for the built frontend
import express from 'express';
import compression from 'compression';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.join(__dirname, 'dist');
const indexHtmlTemplate = fs.readFileSync(path.join(distDir, 'index.html'), 'utf-8');

// Same env var api.ts reads client-side
const API_BASE_URL = process.env.VITE_API_BASE_URL || 'https://backend-production-8744.up.railway.app/api';
const SITE_URL = 'https://kuisoko.store';

const app = express();

app.use(compression());

const escapeHtml = (value) =>
  String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

// Replaces an existing `<meta ... content="...">` or `<title>...</title>` tag's value
const setMetaContent = (html, matchAttr, value) =>
  html.replace(new RegExp(`(${matchAttr}=")[^"]*(")`), `$1${escapeHtml(value)}$2`);
const setTitle = (html, value) => html.replace(/<title>[^<]*<\/title>/, `<title>${escapeHtml(value)}</title>`);

// Mirrors Home.tsx's own DEFAULT_HERO_SLIDES[0]
const DEFAULT_HERO_IMAGE = 'https://images.unsplash.com/photo-1607082348824-0a96f2a4b9da?w=1200&q=80';

// Refreshed on a background timer rather than fetched inside the request handler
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

// Cached briefly in memory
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

// A product's own page: real per-product title/description/photo/structured data, server-rendered so every crawler sees it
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
    // The template's og:image:width/height describe og-image.jpg specifically
    html = html.replace(/\s*<meta property="og:image:width" content="[^"]*">\n/, '\n');
    html = html.replace(/\s*<meta property="og:image:height" content="[^"]*">\n/, '\n');
    html = html.replace(
      '</head>',
      `  <link rel="canonical" href="${escapeHtml(url)}">\n  <script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>\n</head>`
    );

    res.set('Cache-Control', 'no-cache');
    res.send(html);
  } catch (err) {
    // Unknown product id, or the backend's unreachable
    res.set('Cache-Control', 'no-cache');
    res.sendFile(path.join(distDir, 'index.html'));
  }
});

// The homepage's own LCP element is its hero background image
app.get('/', (_req, res) => {
  // Inserted right after the viewport meta tag
  const html = indexHtmlTemplate.replace(
    '<meta name="viewport" content="width=device-width, initial-scale=1.0">',
    `<meta name="viewport" content="width=device-width, initial-scale=1.0">\n  <link rel="preload" as="image" href="${escapeHtml(currentHeroImage)}" fetchpriority="high">`
  );
  res.set('Cache-Control', 'no-cache');
  res.send(html);
});

// Vite content-hashes everything under assets/
app.use('/assets', express.static(path.join(distDir, 'assets'), {
  immutable: true,
  maxAge: '1y',
}));

// Everything else in dist/ isn't content-hashed
app.use(express.static(distDir, { index: false, maxAge: '30d' }));

// SPA fallback
app.use((_req, res) => {
  res.set('Cache-Control', 'no-cache');
  res.sendFile(path.join(distDir, 'index.html'));
});

const port = process.env.PORT || 3000;
app.listen(port, '0.0.0.0', () => {
  console.log(`Frontend server listening on port ${port}`);
});
