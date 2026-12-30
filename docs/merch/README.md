# Merch

Pawtropolis sells its own merch from its own shop. Other companies make and ship it. There is no Shopify and no other shop system.

| Part      | Address                            | Who                         |
| --------- | ---------------------------------- | --------------------------- |
| Shop      | `merch.pawtropolis.tech`           | Everybody, as a guest       |
| Workspace | `pawtropolis.tech/dashboard/merch` | People on `MERCH_ADMIN_IDS` |

State on 2026-12-30: built and tested with sample data. No supplier is connected, no payment service is connected, and nothing is on the host.

- [Suppliers](suppliers.md): Printful and Printify compared
- [Operator guide](operator-guide.md): the daily work
- [Launch runbook](launch-runbook.md): from the branch to the first order, and back

## How it is built

- Both parts are one SvelteKit build in `web/`. `web/src/hooks.ts` sends requests for the shop's host to `web/src/routes/shop/`. `guard.ts` answers 404 to every staff page on that host and to `/shop` on the main host.
- In production the build runs twice, once per host, because the adapter knows one `ORIGIN` per process. The shop's process gets no Discord or session secret.
- Orders, prices and money live in a file of their own, `MERCH_DB_PATH`. The bot never opens it. `migrations.ts` brings it up to date when it is opened. A file made in test mode cannot be opened in live mode, and the other way round.
- Code: `web/src/lib/server/merch/` (server), `web/src/lib/shared/merch/` (money and rules, also used in the browser), `web/src/lib/components/merch/` and `shop/`.
- Everything the shop shows comes from `storefront.ts`. Costs, margins and supplier names stop there. A test reads its output and fails when one gets through.

### Suppliers

`suppliers/types.ts` is the contract of a connector: test, list, availability, costs, shipping, order, look up, cancel, tracking. A connector says what it can do. For the rest the pages tell the operator what to do by hand. A supplier without any connector works through CSV files.

Two fictional suppliers exist for development, Demo North (can do everything) and Demo South (files only). They do not exist in a live shop. A test shop never sends anything to a real supplier, not even a draft.

To add a connector: one file in `suppliers/`, an entry in `suppliers/index.ts`, and the contract tests in `tests/web/merch/`.

### An order

1. The customer enters an address. The cart is split by supplier and shipping profile, and each package gets a rate. If one package cannot ship, nothing is sold.
2. The result is a quote, stored for 30 minutes. When a price, a cost or a rate changes before the payment, the customer sees the new total first.
3. The order is written, then the payment page opens with that exact amount. The page the customer returns to proves nothing: only the payment service's signed message marks an order as paid.
4. Each package waits as **Ready to order**. The operator sends it, or enters the number of an order placed by hand.
5. An order is sent once. If the answer is lost, the supplier is asked whether it has our reference. It is never sent again blindly.

Payment, production and settlement have a state each. One package can be delivered while the other is stuck.

## Words

| Word                | Meaning                                                                                        |
| ------------------- | ---------------------------------------------------------------------------------------------- |
| Net sales           | What customers paid for items and shipping, without tax, after discounts and refunds           |
| You keep            | Net sales minus item cost, print, shipping paid, packaging, supplier tax, duties and card fees |
| Margin              | You keep, divided by net sales                                                                 |
| Left after expenses | You keep, minus running costs such as a subscription                                           |
| Estimate            | Taken from the price list when the order was paid                                              |
| Confirmed           | From an invoice or from the payment service                                                    |

"You keep" is not profit in the sense of a tax return, and a payout is not income. Both pages say so.

## The ledger

- Every amount is a row in `ledger`, in whole cents. Rows are never changed or deleted.
- A confirmed cost replaces the estimate of the same kind for the same package. The estimate stays visible.
- A mistake is corrected with another row that has a reason and a name.
- Each row has a source and a source ID, and the pair is unique. A message that arrives twice books nothing twice.
- Costs of a whole package are shared over its items by their share of net sales. Cents that are left over go to the items with the largest remainder, so the parts always add up.
- Another currency is converted with the exact rate saved for that day. The original amount and the rate stay in the row.

The five worked examples of the plan are tests: `tests/web/merch/money.test.ts` and `orders.test.ts`.

## Environment

`web/.env.example` lists the keys. Without `MERCH_DB_PATH` there is no shop and no Merch tab.

| Key                                                                     | Dashboard                    | Shop       |
| ----------------------------------------------------------------------- | ---------------------------- | ---------- |
| `MERCH_DB_PATH`, `MERCH_MODE`, `PUBLIC_MERCH_ORIGIN`, `MERCH_MEDIA_DIR` | same value                   | same value |
| `MERCH_ADMIN_IDS`                                                       | yes                          | no         |
| `MERCH_IMAGE_HOSTS`                                                     | yes                          | no         |
| `MERCH_STRIPE_SECRET_KEY`                                               | yes, for refunds             | yes        |
| `MERCH_STRIPE_WEBHOOK_SECRET`                                           | yes, the two belong together | yes        |

## Try it

```bash
cd web
npm ci && npx svelte-kit sync
MERCH_DB_PATH=../data/merch-test.db MERCH_ADMIN_IDS=<your Discord ID> \
  PUBLIC_MERCH_ORIGIN=http://merch.localhost:5173 npm run dev
```

The workspace is at `http://localhost:5173/dashboard/merch`, the shop at `http://merch.localhost:5173`. Browsers know `*.localhost` by themselves. Import `tests/fixtures/merch-supplier-demo.csv` to get two products.

## Tests

- `npx vitest run tests/web/merch`: rules, database, suppliers, orders, money, access, backup.
- `cd web && npm run build && npm run e2e`: the whole demo in the installed Chrome, with databases in a temporary folder. `E2E_SHOTS=<folder>` keeps a picture of each page at 1440 and 390 px.
- Nothing in either talks to a supplier or to Stripe. Stripe's adapter is tested with its library against made-up messages. A run against Stripe's test mode is still open (#00341).

## Personal data

- Address and e-mail are in `orders`, and in `quotes` until a day after an unused quote ends.
- An order link cannot be guessed, works for 180 days and shows city and country only.
- Addresses, order links and cookies are taken out of error reports. The proxy does not log order links.
- How long paid orders are kept is the owner's decision (#00367). Until then nothing deletes them.
