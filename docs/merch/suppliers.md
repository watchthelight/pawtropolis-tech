# Printful and Printify

Read from the official documentation on 2026-12-30. No account was made, and neither supplier is connected. Help pages of both refused automated reading, so points marked **(s)** come from search results and need a second look before anybody relies on them.

## Short answer

Both can do what the shop needs. Printify tells the cost of each variant and takes payments per order in whole cents, which fits the import directly. Printful keeps an order as a draft until it is confirmed, which is the safer default. Neither can be chosen on paper: order the same hoodie and shirt from both, and enter both quotes under **Suppliers, Compare costs**.

## What the API can do

| Need                   | Printful                                                    | Printify                                  |
| ---------------------- | ----------------------------------------------------------- | ----------------------------------------- |
| Test the connection    | yes                                                         | yes                                       |
| List our products      | yes (`/store/products`, v1)                                 | yes (`/v1/shops/{id}/products.json`)      |
| Cost per variant       | not in the product list. From catalog prices or an estimate | yes, in the product                       |
| Availability           | yes                                                         | yes                                       |
| Shipping quote         | yes                                                         | yes                                       |
| Estimate a whole order | yes                                                         | no. Add item costs and the shipping quote |
| Place an order         | draft, unless `confirm=true`                                | yes                                       |
| Cancel                 | drafts and pending orders                                   | only while on hold or not paid            |
| Tracking               | yes                                                         | yes                                       |
| Signed messages        | v2 only                                                     | only when a secret is set                 |
| Limit                  | 120 requests a minute                                       | 600 a minute                              |

## Dangers

1. **Printify approves orders by itself.** New stores send orders to production after 24 hours. Set the store to **Manual** before the first test.
2. **Printful's `confirm=true` charges and starts production.** The connector must never send it from a test shop.
3. Printful can put an order back to draft while it works out the costs, also after a confirmation.
4. Both stop taking cancellations soon after the order. A refund to the customer does not stop production.
5. Messages without a signature prove nothing. Read the order again before acting on one.
6. Printful's v2 `DELETE` on an order deletes it. It does not cancel it.

## Terms

|                                | Printful                                                                          | Printify                                                                     |
| ------------------------------ | --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Plan                           | free. Growth $24.99 a month                                                       | free. Premium $39 a month                                                    |
| Does not ship to (s)           | Belarus, Cuba, Ecuador, Iran, North Korea, Russia, Syria, Venezuela, some regions | Belarus, Cuba, Ecuador, Iran, North Korea, Russia, Syria, Palestine, Ukraine |
| Damaged or misprinted          | reprint or refund within 30 days (s)                                              | report within 30 days of delivery, with photos                               |
| Wrong size, change of mind (s) | not taken back                                                                    | not covered                                                                  |
| US sales tax (s)               | charged, unless a resale certificate is accepted                                  | the same, in states where it is registered                                   |
| EU import charges (s)          | the customer pays                                                                 | collected through IOSS                                                       |
| Samples                        | 20% off                                                                           | no discount                                                                  |

Not found for either: GST in Australia and Canada.

## Stripe

- US cards 2.9% + $0.30, foreign cards 1.5% more, currency conversion 1% more, a dispute $15. The settings page starts with the first two. Check them against the real account.
- A hosted payment page cannot change the shipping price later. That is why the shop asks for the address first and sends a fixed amount.
- The documentation is not clear on which address Stripe Tax uses when the shop collected it. The shop works tax out from its own table for now.

## Next steps

1. The owner picks one supplier and makes the account (#00363).
2. Connector for that supplier (#00364), then one real item as a private draft (#00365).
3. Samples (#00366) before anything goes on sale.

## Sources

- Printful: [API v1](https://developers.printful.com/docs/), [API v2](https://developers.printful.com/docs/v2-beta/), [prices](https://www.printful.com/pricing)
- Printify: [API](https://developers.printify.com/), [prices](https://printify.com/pricing/), [quality promise](https://printify.com/the-printify-quality-promise/)
- Stripe: [Checkout sessions](https://docs.stripe.com/api/checkout/sessions/create), [event types](https://docs.stripe.com/api/events/types), [prices](https://stripe.com/pricing), [tax in Checkout](https://docs.stripe.com/payments/checkout/taxes)
