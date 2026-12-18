# Notes for Claude

## Campaign pages are frozen

These five pages are used for the paid ad campaign. Do NOT change them in any way
(including nav and footer changes) until the user explicitly asks for a change and names
that page's URL:

| URL | File |
|---|---|
| https://aleafiate.vercel.app/ | `index.html` |
| https://aleafiate.vercel.app/thank-you | `thank-you.html` (+ `js/thank-you.js`) |
| https://aleafiate.vercel.app/check-eligibility | `check-eligibility.html` (+ `js/eligibility.js`) |
| https://aleafiate.vercel.app/privacy-policy | `privacy-policy.html` |
| https://aleafiate.vercel.app/terms-and-conditions | `terms-and-conditions.html` |

- 2026-12-17: the user said the campaigns are paused and asked for these pages (and 404.html) to link into
  the whole site: nav, CTAs and footer now point to the real pages (how-it-works, pricing, about, faq,
  contact, practitioners, blog) instead of homepage sections. Keep asking before any other change to them.
- 2026-12-18: the user approved a new main nav on every page, campaign pages included: the Contact link and
  phone number are gone from the desktop menu, and a round contact icon (`css/nav-contact.css`) sits next to Book now.
- Make homepage edits on the copies instead: `homepage-v3.html` (exact copy of index.html),
  `homepage.html` or `homepage-v2.html`.
- The campaign pages share these files with the rest of the site, so changing them changes
  the campaign pages too: `css/footer.css`, `js/footer.js`, `css/booking.css`, `js/booking.js`,
  `css/blog.css`, `css/live-style.css`, `css/style.css`, `js/main.js`, `js/vendor/*`.
  Do not edit them for site-wide nav/footer work. Put new nav/footer markup and styles in
  new files (or inline in each non-campaign page) so the campaign pages stay exactly as they are.
- `css/pages.css` and `js/pages.js` are not loaded by any campaign page.
- `css/brand.css` (2026-11-13, requested by the user for every page including the campaign pages) holds the
  site-wide button (`.abtn`), sub-heading pill (`.sub-pill`) and heading (`.ah`, `.ah--sec`, `.ah--light`) styles
  from the About page. Every page loads it, campaign pages included, so editing it changes the campaign pages too.
- The whole site currently has `<meta name="robots" content="noindex, nofollow">` (requested
  2026-11-13). Keep it on new pages until the user asks to make pages visible.

## 404 page uses the campaign header and footer

Ad visitors can land on `404.html`, so its header, phone menu and footer are kept identical to
the campaign pages (copied from `thank-you.html`). Leave `404.html` out of site-wide nav/footer
changes; when the campaign header/footer changes, copy it to `404.html` too.
