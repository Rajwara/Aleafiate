# Blog from WordPress

The client's team writes blog posts in WordPress. The website stays on Vercel and pulls the posts in
when it builds, using the site's own blog design. Visitors never see the WordPress site.

```
WordPress (writing)  --publish-->  Vercel deploy hook  -->  node scripts/build-blog.mjs  -->  dist/ (live site)
```

- `scripts/build-blog.mjs` copies the site into `dist/` and writes `blog.html` plus one `blog-<slug>.html`
  per published post. Every other page, the campaign pages included, is copied unchanged.
  - Without `WP_URL` the copy is exact (today's hand-written blog).
  - If WordPress can't be reached the build fails, so Vercel keeps the last good version live.
  - Images are copied into `dist/images/blog/`, so the site doesn't depend on WordPress staying up.
- Design source: `blog.html` and `blog-why-follow-ups-matter.html`. The parts filled from WordPress are
  between `<!-- cms:… -->` markers. Change the design there; keep the markers.
- `wordpress/aleafiate-site-connector/`: WordPress plugin. It starts a rebuild when a post is published,
  updated, unpublished or deleted (or a topic changes), adds **Settings → Aleafiate website** with a
  "Rebuild website now" button, keeps WordPress out of Google, and can send WordPress visitors to the main site.

## Writing posts (for the client's team)

| In WordPress | On the website |
|---|---|
| Title | Page heading and card title |
| Excerpt (post sidebar) | Summary under the heading, on cards, and the Google description |
| Category | Topic tag and blog filter pill. Use one per post |
| Featured image (with alt text) | Cover picture and card picture |
| Heading, Paragraph, List, Image, Table blocks | Styled like the current posts |
| Quote block | Green highlighted box |
| "Stick to the top of the blog" | Shown as the Featured article. Tick it on one post to change the featured article; new posts never replace it on their own, they appear in the list below |
| URL slug | Page address: `/blog-<slug>` |

Read time is worked out from the word count. The "general information, not medical advice" note is added
to every post automatically. Posts must still follow the site rules: no promotion of prescription
medicines, no cannabis/THC wording.

## Going live

1. WordPress (e.g. `cms.aleafiate.com.au`): install the plugin (zip the `aleafiate-site-connector` folder,
   then Plugins → Add New → Upload). Set Settings → Permalinks to "Post name". Create the categories.
2. Vercel → Project → Settings:
   - Environment Variables: `WP_URL` = the WordPress address, e.g. `https://cms.aleafiate.com.au`
   - Git → Deploy Hooks: create one for the production branch and copy its URL.
3. WordPress → Settings → Aleafiate website: paste the deploy hook URL, enter the main website address,
   tick "Send visitors… to the main website", save, then click **Rebuild website now**.
4. Add to `vercel.json` (only once steps 1–3 are done):
   ```json
   "buildCommand": "node scripts/build-blog.mjs",
   "outputDirectory": "dist",
   ```
5. Keep the URL slugs of the 3 existing posts (`first-telehealth-consultation`,
   `initial-consultation-checklist`, `why-follow-ups-matter`): the homepage links to them.

## Testing locally

```
WP_URL=http://localhost:8080 node scripts/build-blog.mjs
cd dist && python3 -m http.server 8766
```
