// Builds the site into dist/, filling the blog from WordPress.
//
//   WP_URL=https://cms.example.com node scripts/build-blog.mjs
//
// - WP_URL not set: dist/ is an exact copy of the site (the hand-written blog stays).
// - WP_URL set: blog.html and one blog-<slug>.html per published post are written from
//   WordPress posts, using blog.html and blog-why-follow-ups-matter.html as the design.
//   If WordPress can't be reached the build fails, so Vercel keeps the last good version live.
//
// Only blog pages are generated. Every other page (campaign pages included) is copied unchanged.

import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import http from 'node:http';
import https from 'node:https';

const ROOT = new URL('..', import.meta.url).pathname;
const OUT = join(ROOT, 'dist');
const WP_URL = (process.env.WP_URL || '').replace(/\/+$/, '');
const POST_TEMPLATE = 'blog-why-follow-ups-matter.html';
const SKIP = new Set(['.git', '.github', '.vercel', 'dist', 'node_modules', 'scripts', 'wordpress', 'CLAUDE.md', 'README.md', 'vercel.json', '.vercelignore', '.gitignore']);

// ---------- copy the site ----------
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT);
for (const entry of await readdir(ROOT)) if (!SKIP.has(entry)) await cp(join(ROOT, entry), join(OUT, entry), { recursive: true });
if (!WP_URL) { console.log('WP_URL not set: copied the site as it is.'); process.exit(0); }

// ---------- read WordPress ----------
// Plain http(s) GET with redirects; works with any WordPress host (and PHP's built-in test server).
function get(url, hops = 5) {
  return new Promise((resolve, reject) => {
    const lib = url.startsWith('https:') ? https : http;
    const req = lib.get(url, { headers: { Accept: '*/*', 'User-Agent': 'aleafiate-site-build' }, timeout: 30000 }, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && hops > 0) {
        res.resume();
        return resolve(get(new URL(res.headers.location, url).href, hops - 1));
      }
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        const body = Buffer.concat(chunks);
        if (res.statusCode >= 400) return reject(new Error(`${res.statusCode} for ${url}`));
        resolve({ body, headers: res.headers });
      });
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error(`timed out: ${url}`)));
    req.on('error', reject);
  });
}
async function getJSON(path) {
  const { body, headers } = await get(WP_URL + path);
  return { data: JSON.parse(body.toString('utf8')), pages: Number(headers['x-wp-totalpages'] || 1) };
}
async function getAll(path) {
  const all = [];
  for (let page = 1, pages = 1; page <= pages; page++) {
    const r = await getJSON(`${path}${path.includes('?') ? '&' : '?'}per_page=100&page=${page}`);
    all.push(...r.data); pages = r.pages;
  }
  return all;
}

let posts, cats;
try {
  posts = await getAll('/wp-json/wp/v2/posts?_embed=author,wp:featuredmedia&status=publish&orderby=date&order=desc');
  cats = await getAll('/wp-json/wp/v2/categories?hide_empty=true');
} catch (err) {
  console.error(`Could not read posts from WordPress (${WP_URL}): ${err.message}`);
  process.exit(1);
}
console.log(`WordPress: ${posts.length} posts, ${cats.length} topics`);

// ---------- helpers ----------
const catById = new Map(cats.map(c => [c.id, c]));
const isUncat = c => !c || /^uncategori[sz]ed$/.test(c.slug);
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// WordPress gives titles/excerpts as HTML with entities; turn into plain text, then escape for our pages.
const decode = s => String(s)
  .replace(/<[^>]*>/g, '')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&nbsp;/g, ' ').replace(/&hellip;/g, '…').replace(/&quot;/g, '"').replace(/&#039;|&apos;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
  .replace(/\s+/g, ' ').trim();
const text = s => esc(decode(s));
const words = html => decode(html).split(' ').filter(Boolean).length;
const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const dateParts = iso => { const [y, m, d] = iso.slice(0, 10).split('-').map(Number); return { y, m: months[m - 1], d, iso: iso.slice(0, 10) }; };
const pageFor = slug => `blog-${slug}.html`;

// Copy a WordPress image into dist/images/blog/ so the site never depends on WordPress being up.
const fetched = new Map();
async function localImage(url) {
  if (!url) return '';
  if (fetched.has(url)) return fetched.get(url);
  const name = basename(new URL(url).pathname).replace(/[^\w.-]/g, '-');
  const rel = `images/blog/${name}`;
  const { body } = await get(url);
  await mkdir(join(OUT, 'images/blog'), { recursive: true });
  await writeFile(join(OUT, rel), body);
  fetched.set(url, rel);
  return rel;
}

// Map links to WordPress posts onto the site's post pages.
const slugs = new Set(posts.map(p => p.slug));
function siteLink(href) {
  if (!href.startsWith(WP_URL)) return href;
  const path = href.slice(WP_URL.length).replace(/^\/|\/$/g, '').split(/[?#]/)[0];
  if (!path) return 'index.html';
  const last = path.split('/').pop();
  return slugs.has(last) ? pageFor(last) : href;
}

// Turn WordPress post HTML into the site's article markup.
async function cleanContent(html) {
  html = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, '')
    .replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, '<div class="callout">$1</div>')
    .replace(/<(h[2-4])\b[^>]*>/gi, '<$1 class="ah">')
    .replace(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi, '<h2 class="ah">$1</h2>')
    .replace(/\s(class|style|id|srcset|sizes|decoding|data-[\w-]+)="[^"]*"(?=[^<]*>)/gi, (m, attr, off, s) => {
      // keep the classes we add ourselves
      return /class="(ah|callout)"/.test(m) ? m : '';
    })
    .replace(/<p>\s*(&nbsp;)?\s*<\/p>/g, '')
    .replace(/href="([^"]*)"/g, (_, h) => `href="${esc(siteLink(h.replace(/&amp;/g, '&')))}"`);
  // images: copy locally, lazy-load
  const imgs = [...html.matchAll(/<img\b[^>]*>/gi)];
  for (const [tag] of imgs) {
    const src = (tag.match(/src="([^"]+)"/) || [])[1];
    const alt = (tag.match(/alt="([^"]*)"/) || [, ''])[1];
    const rel = src ? await localImage(src.replace(/&amp;/g, '&')) : '';
    html = html.replace(tag, rel ? `<img src="${rel}" alt="${alt}" loading="lazy">` : '');
  }
  return html.replace(/\n{2,}/g, '\n').trim();
}

// ---------- shape the posts ----------
const items = [];
for (const p of posts) {
  const cat = (p.categories || []).map(id => catById.get(id)).find(c => !isUncat(c));
  const media = p._embedded?.['wp:featuredmedia']?.[0];
  const sizes = media?.media_details?.sizes || {};
  const imgUrl = (sizes['1536x1536'] || sizes.large || {}).source_url || media?.source_url || '';
  const content = await cleanContent(p.content.rendered);
  let excerpt = decode(p.excerpt.rendered).replace(/\s*\[…\]$/, '…');
  items.push({
    slug: p.slug,
    href: pageFor(p.slug),
    title: text(p.title.rendered),
    excerpt: esc(excerpt),
    cat: cat ? { name: esc(decode(cat.name)), slug: cat.slug } : null,
    date: dateParts(p.date),
    read: Math.max(1, Math.ceil(words(p.content.rendered) / 200)),
    author: esc(decode(p._embedded?.author?.[0]?.name || 'Aleafiate team')),
    img: await localImage(imgUrl),
    alt: esc(media?.alt_text || ''),
    sticky: !!p.sticky,
    content,
  });
}

// ---------- templates ----------
function fill(html, name, inner, file) {
  const re = new RegExp(`(<!-- cms:${name} -->\\n)[\\s\\S]*?(\\s*<!-- /cms:${name} -->)`);
  if (!re.test(html)) throw new Error(`marker cms:${name} missing in ${file}`);
  return html.replace(re, (_, a, b) => a + inner + b);
}
const ICON_CAL = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="4" width="14" height="13" rx="2.5"/><path d="M3 8h14M7 2.5v3M13 2.5v3"/></svg>';
const ICON_CLOCK = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="10" cy="10" r="7.5"/><path d="M10 6v4l2.5 1.5"/></svg>';
const ICON_ARROW = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M3 8h10M9 4l4 4-4 4"/></svg>';
const longDate = d => `${d.m} ${d.d}, ${d.y}`;
const shortDate = d => `${d.d} ${d.m} ${d.y}`;
const media = (it, cls, extra = '') => it.img ? `<img src="${it.img}" alt="" ${extra}>` : '';

// blog.html
if (items.length) {
  const file = 'blog.html';
  let html = await readFile(join(ROOT, file), 'utf8');
  // The featured article only changes when the team picks a new one: the post ticked "Stick to the top of
  // the blog" in WordPress. Without one, the article already featured on blog.html stays featured
  // (new posts go into the list below it); only if that post no longer exists does the newest take its place.
  const current = (html.match(/<!-- cms:featured -->[\s\S]*?class="bl-feat__media" href="([^"]+)"/) || [])[1];
  const feat = items.find(i => i.sticky) || items.find(i => i.href === current) || items[0];
  const featHTML = `    <article class="bl-feat" data-up>
      <a class="bl-feat__media" href="${feat.href}" tabindex="-1" aria-hidden="true">${media(feat, '', 'fetchpriority="high"')}<span class="bl-tag bl-tag--dot">Featured article</span></a>
      <div class="bl-feat__body">
        ${feat.cat ? `<span class="bl-cat">${feat.cat.name}</span>` : ''}
        <h2><a href="${feat.href}">${feat.title}</a></h2>
        <p>${feat.excerpt}</p>
        <div class="bl-feat__foot">
          <div class="bl-meta"><span class="bl-av" aria-hidden="true"><img src="favicon.svg" alt=""></span><span><b>${feat.author}</b><small><time datetime="${feat.date.iso}">${shortDate(feat.date)}</time> · ${feat.read} min read</small></span></div>
          <a class="abtn" href="${feat.href}"><span class="abtn__t"><span class="abtn__l">Read article</span><span class="abtn__l abtn__l--2" aria-hidden="true">Read article</span></span><span class="abtn__arrow"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4"/></svg></span><span class="abtn__bg" aria-hidden="true"></span></a>
        </div>
      </div>
    </article>`;
  // topic filter: topics in order of their newest post
  const topics = [];
  for (const it of items) if (it.cat && !topics.some(t => t.slug === it.cat.slug)) topics.push(it.cat);
  const tabsHTML = `    <div class="tabs bl-tabs" data-target="#bl-grid" role="group" aria-label="Filter articles by topic" data-up><button type="button" class="bl-tab is-active" data-filter="all">All</button>${topics.map(t => `<button type="button" class="bl-tab" data-filter="${t.slug}">${t.name}</button>`).join('')}</div>`;
  const gridHTML = items.map(it => `      <a class="bl-card" href="${it.href}" data-cat="${it.cat ? it.cat.slug : 'other'}">
        <div class="bl-card__media">${media(it, '', 'loading="lazy"')}${it.cat ? `<span class="bl-tag">${it.cat.name}</span>` : ''}</div>
        <div class="bl-card__body">
          <h3>${it.title}</h3>
          <p>${it.excerpt}</p>
          <div class="bl-meta"><span class="bl-av" aria-hidden="true"><img src="favicon.svg" alt=""></span><b>${it.author}</b><span><time datetime="${it.date.iso}">${shortDate(it.date)}</time> · ${it.read} min read</span></div>
        </div>
      </a>`).join('\n');
  html = fill(html, 'featured', featHTML, file);
  html = fill(html, 'tabs', tabsHTML, file);
  html = fill(html, 'grid', gridHTML, file);
  await writeFile(join(OUT, file), html);
}

// blog-<slug>.html
const tpl = await readFile(join(ROOT, POST_TEMPLATE), 'utf8');
for (const it of items) {
  const related = [...items.filter(o => o !== it && o.cat?.slug === it.cat?.slug), ...items.filter(o => o !== it && o.cat?.slug !== it.cat?.slug)].slice(0, 2);
  let html = tpl
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${it.title} | Aleafiate Health Clinics</title>`)
    .replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${it.excerpt}">`);
  html = fill(html, 'hero', `      <div class="article-meta" data-up>${it.cat ? `<span class="post__tag">${it.cat.name}</span>` : ''}<span>${ICON_CAL}${longDate(it.date)}</span><span>${ICON_CLOCK}${it.read} min read</span></div>
      <h1 class="ah" data-words>${it.title}</h1>
      <p class="lede" data-up>${it.excerpt}</p>`, it.href);
  html = fill(html, 'cover', it.img ? `    <div class="article-cover" data-up><img src="${it.img}" alt="${it.alt}"></div>` : '', it.href);
  html = fill(html, 'body', it.content, it.href);
  html = fill(html, 'related', related.map(o => `      <a class="post" href="${o.href}">
        <div class="post__media">${media(o, '', 'loading="lazy"')}${o.cat ? `<span class="post__tag">${o.cat.name}</span>` : ''}</div>
        <span class="post__date">${ICON_CAL}${longDate(o.date)}</span>
        <h3>${o.title}</h3>
        <span class="post__more">Read article ${ICON_ARROW}</span>
      </a>`).join('\n'), it.href);
  await writeFile(join(OUT, it.href), html);
}
console.log(`Wrote blog.html and ${items.length} post pages: ${items.map(i => i.href).join(', ')}`);
