# Immersive experiment: Cloudflare branch preview

Use the existing DEV Worker `myportfolio`. DEV remains its production branch (`dev`); this branch is only a non-production Preview.

Dashboard → Settings → Builds → Previews Base:
- Builds for Preview branches: enabled.
- Build command: `node scripts/build-staging.mjs`.
- Preview command: `npx wrangler preview` (uses this branch's root `wrangler.jsonc`).
- Root directory: `/`.
- Preview URLs: enabled (verify actual URL after build).

The root configuration targets `myportfolio` and serves `preview/`. The build validates staging meta robots and `X-Robots-Tag: noindex`. No change to production configuration, routes, or DNS.

After each successful preview build, use the actual URL shown by Cloudflare for visual review; check that the response is non-indexable and that the immersive assets load. Do not promote a Preview to production. The first build is requested by this documentation commit; deployment and URL must still be verified in Cloudflare.

Reference: https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/
