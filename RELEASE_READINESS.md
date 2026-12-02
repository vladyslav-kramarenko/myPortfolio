# DEV → production release candidate — review gates

Last content update: 2026-12-01. **This checklist is a release gate, not a statement that everything has already passed.**

## Scope of this candidate
- Preserve the typewriter hero and the existing light/dark themes.
- Improve the visual hierarchy of Featured Projects; keep the headline **Less talk. More building.**
- Lead with an evidence-conscious **Operational reporting integration** case, followed by RAG and Leo Racer.
- Offer a searchable, filterable `/portfolio` gallery without deleting 13 historical project records.
- Use actual site captures for Leo Racer, Tic-Tac-Toe and Lagrange; identify older media explicitly as historical.
- Keep sensitive business systems private and don't invent architecture, metrics, screenshots or attribution.
- Use `PROJECT_UPDATES.md` as the repeatable, manually initiated monthly review process.

## Automated gates before a pull request to main
- [ ] `scripts/build-staging.mjs` and `scripts/build-production.mjs` both pass on the *latest* DEV commit.
- [ ] `scripts/test-portfolio.mjs`, `scripts/test-portfolio-evidence.mjs` and `scripts/test-screenshots.mjs` pass.
- [ ] Production SEO canonicals, indexability, sitemap and robots pass.
- [ ] Historical file integrity (173 original paths), 24 redirects and 13 former Angular routes pass.
- [ ] Mobile typewriter, viewport/no-horizontal-overflow, light/dark and navigation tests pass.
- [ ] All current public screenshots referenced from `/portfolio` exist in the generated build.
- [ ] The staging Worker serves the updated project content while remaining `noindex`.
- [ ] `main` remains unchanged until the review has been accepted.

## Manual visual/recruiter review before promotion
- [ ] Open `https://dev.kramarenko.info` on a phone and desktop, in dark and light modes.
- [ ] Check that the featured business case is understandable without showing internal information.
- [ ] Check the **actual images** for content accuracy: no login screen, loading placeholder or cropped UI presented as finished work.
- [ ] Check `/portfolio`: image crop, filter chips, search, keyboard operation and working destinations.
- [ ] Confirm the main recruiter path: specialty → work → experience → resume/contact.
- [ ] Review exact claims for employer permission and independently verifiable evidence.
- [ ] Sign off on the appearance and copy before PR `dev → main`.

## Known limitations, not represented as completed
- `numerical.kramarenko.info` did not provide a reliable automated full-page screenshot (Chrome CDP timed out). Its thumbnail is explicitly labeled **historical preview**, not a current-app image. Replace only with a verified capture.
- `old.kramarenko.info` still has a separate SPA fallback problem on old `/portfolio/:id` paths. The new production site protects these URLs with its own redirects. This legacy-host audit is advisory, not silently suppressed.
- The business reporting case has no approved production screenshots, detailed architecture or verified numeric outcomes. Its diagram is illustrative.
- Screenshot automation commits verified public images to **dev only**. GitHub Actions bot commits do not necessarily trigger a further CI run; verify the final DEV SHA explicitly.

## Promotion / rollback
1. Ensure the final DEV commit has a green **Legacy URL preservation** workflow.
2. Manually review DEV at the exact current commit.
3. Open PR `dev → main` and require `verify-legacy-urls`; review the diff and merge intentionally.
4. Check production Worker and `kramarenko.info` after deployment; verify old URLs, `www`/HTTP redirects, subdomains, email DNS and Search Console.
5. If production fails, roll back only the production Worker to the prior verified deployment; keep DEV and the previous Git commit available.
