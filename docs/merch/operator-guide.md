# Operator guide

Everything is in the dashboard under **Merch**. The first page lists what waits for you, each with a link to where it is done.

## Add products

1. **Suppliers, Import a file.** Save the supplier's sheet as CSV and choose it. The page shows what is new, changed or gone before anything is saved. Fix the columns on the right if one was read wrong. Tick "complete list" only when the file holds everything the supplier has.
2. **Products, Add from supplier.** Pick items or open one to pick colors and sizes. They become private drafts.
3. **Products, Artwork.** Look at each design and approve it. A new version of the art has to be approved again.
4. Open the product. Write the texts, add pictures, and say that we may use them. Write sizes in cm, the shop adds inches.
5. **Preview** shows the customer's page. **Publish now** works once the list on the right is green. A size that is sold out does not hold up the rest.

Importing the same file twice changes nothing. An import never publishes, and never changes your texts or your prices.

## Set prices

1. **Pricing.** Tick variants, choose for example "reach a margin of 40", round to .99 and press **Work out prices**. Nothing is saved yet.
2. Compare before and after, give a reason, then save.
3. The calculator on the right shows one order in detail. Choose a country to see shipping, tax and the foreign card fee.

A price under the margin floor stops that variant from selling. You can allow it on the product page, with a reason.

When a supplier raises a cost, it shows under **Suppliers**, at the supplier. Your price stays. Accept the change once you have looked at the price.

## Send orders

1. **Orders** shows **Ready to order** first.
2. With a connected supplier: check the package and press **Send to**. With another one: **Copy it** gives the text for the supplier. Place the order there, then enter its number.
3. Enter tracking when it comes. The customer sees it on the order page.
4. Set a parcel to delayed, delivered, returned or lost when you hear so.

**Needs attention** means a human has to look. Read the reason. If it says that an answer was lost, look at the supplier whether the order is there before you do anything else.

An order **on hold** was paid with something wrong, for example after it had ended. Check price and stock, then lift the hold or refund it.

## Money

- When the supplier's bill comes, open the order and use **Enter what the supplier charged**. The estimate stays visible next to it. Every bill needs an invoice number, and a correction needs a note.
- Once a week: open **Orders, Bill missing**, and enter what is not there yet.
- Compare "At the payment service" and the payouts with what the payment service shows.
- Subscriptions and samples go under **Expenses**, not into an order.
- **Save as CSV** gives one line per order, without names or addresses.

## Refunds, returns, lost parcels

- **Send money back** pays the customer. It does not stop production and does not bring the supplier's money back.
- Ask the supplier first whether it can still stop the order. Then use **Cancel this package**.
- When the supplier credits you, book it under **Book a supplier credit or another cost**.
- A replacement goes under **The supplier sends it again**. It adds a cost to the order and no sale. Then add its tracking to the same package.
- Send tax back with the items it was paid for.

## Add a country

1. Find out about sales tax, import charges, consumer rules and returns for it. Somebody has to have checked, this page cannot.
2. **Shipping, Add a country.** Enter the tax, write what was checked and where, and tick that it was reviewed.
3. Add a rate for each supplier that ships there, from its price list or a quote.
4. **Try an address** with real items.
5. Open the country.

A country without a checked rate is refused at the checkout. There is no fallback rate.

## When something breaks

| What                              | Do                                                                                     |
| --------------------------------- | -------------------------------------------------------------------------------------- |
| Wrong prices or a payment problem | **Settings**, turn **Customers can order** off. The shop stays readable                |
| Orders go out wrong               | **Settings**, turn **Send paid orders to suppliers without asking me** off             |
| One supplier has an outage        | Pause its products. Orders already paid wait as ready                                  |
| A paid order cannot be made       | Write to the customer, then refund it in full                                          |
| The database is damaged           | Restore last night's copy: [Backup, in the launch runbook](launch-runbook.md#3-backup) |
| The site is down                  | Payments still arrive. The payment service repeats its messages for days               |
