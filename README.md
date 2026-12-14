# Tricard Terminal

Open **Add card** and enter a PSA certificate number or paste its PSA URL. Select CGC or BGS for those graders. Numbers with eight or more digits trigger lookup automatically. Press Enter for shorter numbers. Review the grade and estimate before saving. A first lookup can take a couple of minutes.

CardOS receives the grader and certificate number. Estimates come from its Card Ladder field. Editing a value switches to a manual estimate. The browser checks linked prices after a day when the app is open, and uses Frankfurter for USD/SGD. Portfolio settings allow a fixed rate. Inventory, costs, photos, balances and trades are stored in this browser on this domain. Use Backup JSON before changing browsers or clearing data.

## Set up production once

1. Create a [CardOS key](https://business.getcardos.com/docs/authentication). Each successful lookup, including retries, consumes a credit. Check the [provider quota](https://business.getcardos.com/pricing).
2. In the existing Cloudflare Pages project for tricard.neilaryankota.com, open Settings → Variables and Secrets → Production. Save CARDOS_API_KEY and PRICING_ACCESS_KEY as encrypted secrets. Generate a separate random password of at least 24 characters for PRICING_ACCESS_KEY. Enter only that password in the app to unlock pricing for 30 days on this browser.
3. In [GitHub Actions secrets](https://github.com/AKTHEPRO47/tricard/settings/secrets/actions), add CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN. Use a [Cloudflare Pages Edit token](https://developers.cloudflare.com/pages/how-to/use-direct-upload-with-continuous-integration/) scoped to the hosting account.
4. Run the [Pages workflow](https://github.com/AKTHEPRO47/tricard/actions/workflows/pages.yml) on main. Subsequent pushes test and deploy automatically. Without both GitHub secrets the workflow only tests. The script selects the project by domain and uses its existing production branch.
5. Check a known certificate on the live domain. The deployment check only verifies that the pricing API requires authentication. Compare the returned grade and price with your slab before saving.

## Development

Use Node 24 and run `npm ci`. Run `npm run dev` for Astro development and `npm test` for offline checks. To test pricing locally, put both pricing secrets in an ignored .dev.vars file, run `npm run build`, and start `npx wrangler@4 pages dev dist`. Run `npm run deploy` on Linux with both Cloudflare environment variables for a production deployment. Only dist/ is published.

The gallery uses CSS 3D transforms, pointer tilt and swipe navigation. Its three original illustrations appear only in an empty vault. Add a photo for a custom card face. The gallery honors reduced motion preferences.
