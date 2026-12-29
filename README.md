<a href="https://layerwise.app"><img src="https://layerwise.app/powered-by.png" alt="Powered by Layerwise" width="174" height="28" /></a>

# Petty Cash

An expense app for small companies. An employee photographs a receipt and types 4 facts. A manager approves claims from 1 pile. The bookkeeper checks them, exports 1 clean file, and marks it paid. The app never moves money and never reads a receipt.

The 3 colors mean the same thing everywhere: **white** is yours, **yellow** is with your manager, **pink** is with the bookkeeper.

The home page is the app itself, with a made-up company. Whatever a visitor tries there stays in their browser.

## Make it yours

| To change | Edit |
| --- | --- |
| Name, colors, fonts, limits, starting rates, and which parts are on | `src/petty.config.ts` |
| Rules a new company starts with | `src/company/rules.ts` |
| Categories a new company starts with | `src/company/categories.ts` |
| The sample company, its people, and projects | `src/sample/company.ts` |
| The sample's 140 lines, notes, and claims | `src/sample/claims.ts` |
| What the 24 sample receipts say | `src/sample/receipts.ts`, then `pnpm receipts` |
| The logo and every icon | `design/logo.svg`, then `pnpm icons` |

### Change a rule

Open `src/company/rules.ts`. Each rule has the words people read, how it's checked, and a limit:

```ts
{
  id: 'dinner-person',
  words: 'Dinner is up to {limit} a person.',
  kind: 'per person',
  category: 'dinner',
  limit: '45'
}
```

`{limit}` turns into the amount. The top of the file lists each `kind`. The sample uses the same rules at once. Companies that already exist keep theirs, and their owner changes them in **Settings → Rules**.

### Change a category

Open `src/company/categories.ts`. Change `name` or `account` freely. Keep the `id`: rules and sample lines point to it. `asks` decides what the form asks for, such as people for a dinner. Existing companies change theirs in **Settings → Categories**.

If the browser already has a changed sample, select **Start the sample over** on the home page to see the new files.

### After changing the sample

Run `pnpm test`. It checks that the sample still has 22 people, 140 lines, 6 explained exceptions, 2 doubles, and that every paper matches its line.

## Who does what

| Role | Sees | Decides |
| --- | --- | --- |
| Employee | Their own lines | Nothing |
| Manager | Their own and their people's | Step 1 for their people |
| Bookkeeper | Everything a manager approved | Step 2, batches, rates |
| Owner | Everything that was sent | Both steps, settings, people |

- Nobody decides on their own claim, at any step or in any role. An owner's claim goes to another owner, or to a manager if there is only 1 owner.
- A claim above the owner's limit needs an owner between the 2 steps. If its claimant is the only owner, that extra step is left out.
- A line that isn't sent yet is private, also from the owner.
- Changing the amount, currency, date, shop, category, project split, or receipt of an approved line sends it back to step 1.
- An exported batch is locked. A correction is a new line with the difference, at the rate of the original line.
- A bookkeeper may put their own line in a batch and mark that batch paid, but only after 2 other people approved the line.
- The history of approvals and changes can only grow.

## Good to know

- Rates are typed by the bookkeeper: 1 per month for each currency, and a start date for mileage and allowances.
- The app sends at most 100 emails a day, counted in the database. The hosting plan can allow fewer. An action is saved also when its email isn't sent.
- Photos and lines added without a connection wait on the phone and go out once each.
- Opening the app without a connection works in the published app, after 1 visit with a connection. The service worker is `public/sw.js`.
- Photos lose their location data in the browser, and the server checks again.
- HEIC works in browsers that can read it, such as Safari. Others ask for a JPEG.

## Work on it

```bash
pnpm dev            # start the app
pnpm test           # rules, roles, money, files, offline, and reports
pnpm lint
pnpm check-types
pnpm build
pnpm db:generate --name what_changed
pnpm db:migrate     # local database
pnpm receipts       # draw the sample receipts again, or 1: pnpm receipts r07
pnpm icons          # draw every icon and the share image again
```

`pnpm receipts` and `pnpm icons` need Google Chrome. They run without a window.

| Folder | What's in it |
| --- | --- |
| `src/core/` | The rules of the app without any screen or database. The server and the sample both use it |
| `src/server/` | Database, files, and email. Every function checks the role here |
| `src/desk/` | The screens |
| `src/styles/petty.css` | How the paper looks |
| `src/sample/`, `src/company/` | Plain files to edit |
| `tests/` | Tests against a real SQLite database with the project's migrations |

## Design

A carbon copy book: flat sheets, crisp black print, dotted perforations, and square corners. Blue is only for what a person writes, and red only for what is wrong. The 2 movements are a sheet tearing off and a claim being swiped. Both stop for people who ask for less motion.

## Fonts

All fonts are included in the build and use the SIL Open Font License 1.1.

| Font | Used for |
| --- | --- |
| [Hepta Slab](https://github.com/mjlagattuta/Hepta-Slab) | Amounts and headlines |
| [Libre Franklin](https://github.com/impallari/Libre-Franklin) | Everything else |
| [Share Tech Mono](https://fonts.google.com/specimen/Share+Tech+Mono), [Courier Prime](https://quoteunquoteapps.com/courierprime/), [VT323](https://fonts.google.com/specimen/VT323) | Printed on the sample receipts |

The receipts are drawn by `scripts/receipts/`. The shops, people, and company are invented.
