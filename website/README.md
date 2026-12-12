# Voice Key Website

Bilingual Astro marketing site deployed with Cloudflare Workers Static Assets at
`https://voicekey.buildwithais.com`. The light, responsive design emphasizes free
open-source software, local recognition and optional user-selected AI services.

## Structure

- `src/components/HomePage.astro` renders localized features, scenario tabs, FAQs and downloads.
- `src/components/Hero.astro` plays a local four-second text example over responsive sizes of
  `src/assets/alpine-lake.webp`. Reduced-motion users get the finished example immediately.
- `src/components/SiteHeader.astro` handles the mobile menu and keeps the current section when switching languages.
- `src/components/Recognition.astro` renders the model comparison on the homepage and guide.
- `src/layouts/BaseLayout.astro` owns metadata, localized `public/share-{en,zh}.jpg` previews,
  software structured data, footer and skip link. The 404 page is noindex.
- `src/content.ts` holds the bilingual guides, privacy text, model details and version differences.
- `src/pages/[...path].astro` renders the guide and privacy pages with section navigation.
- `src/pages/[...document].md.ts` and `src/pages/llms.txt.ts` generate Markdown and the product
  index from the same model descriptions.
- `src/styles/global.css` covers responsive layouts and reduced-motion support.
- `public/robots.txt` and `astro.config.mjs` control crawling and the localized HTML sitemap.

Homepages are `/` and `/zh/`. Guides are `/guide/` and `/zh/guide/`;
privacy pages are `/privacy/` and `/zh/privacy/`. Markdown versions use `.md`
instead of the final slash. Release links resolve through GitHub's latest release
page so unavailable or stale architecture-specific artifacts are not advertised.
There are no runtime third-party font requests, microphone access or analytics.

## Commands

Use Node.js 26 LTS and npm 12. Wrangler is pinned by the site lockfile.

```bash
npm ci
npm run dev
npm run build
npm run preview
npm run deploy
```

Deployment builds the site and publishes through `wrangler.jsonc` to the existing
`voicekey-site` Worker and `voicekey.buildwithais.com/*` route. Verify English and
Chinese layouts, scenario tabs, FAQ disclosure, language links, downloads, 404,
metadata, sitemap and Markdown endpoints before publishing. When publishing a new desktop
version, check the release notes in the download section and `recognition()` against the release
tag. Compare model names and download sizes with `src/pages/settings/AsrSection.tsx` in the
desktop app. Check dictionary and provider claims against the dictation and translation code.
