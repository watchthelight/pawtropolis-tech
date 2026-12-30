# Launch runbook

Nothing here has been done. Each part needs the owner's yes. Merging the branch opens no shop: without `MERCH_DB_PATH` there is no Merch tab, and without `.env.merch` on the host there is no shop process.

## 1. Decisions (#00367)

- [ ] Who sells: legal name, country, support address
- [ ] Supplier, plan and contract (#00363)
- [ ] Rights to every design and picture
- [ ] Countries at the start, each with tax, import and consumer rules checked (#00368)
- [ ] Texts for shipping, returns, privacy, terms and contact. The shop refuses live orders until all five are approved
- [ ] Money to pay suppliers before the first payout
- [ ] How long orders with addresses are kept
- [ ] Mail service (#00370). Until then a live shop writes mails but holds them

## 2. Test shop on the host

1. Make a folder outside the release folder: `/home/ubuntu/pawtropolis-merch`, mode 700.
2. Add to the dashboard's `.env`: `MERCH_DB_PATH=/home/ubuntu/pawtropolis-merch/test.db`, `MERCH_MODE=test`, `MERCH_ADMIN_IDS`, `PUBLIC_MERCH_ORIGIN=https://merch.pawtropolis.tech`.
3. Write `.env.merch` in the release folder, mode 600, with the shop's keys from the table in the [README](README.md#environment). No Discord key, no session secret.
4. Put a password in front of the host in Cloudflare Access while it is a test.
5. `pm2 startOrRestart ecosystem.config.cjs`, then `pm2 save`. The app `pawtropolis-merch` listens on `127.0.0.1:3005`.
6. Nginx: copy `nginx/pawtropolis-merch-proxy.conf` to `/etc/nginx/snippets/` and `nginx/merch.pawtropolis.tech.conf` to the sites. `nginx -t`, then reload. The shop writes its own access log, without the referrer: the referrer of a picture on an order page is the order link.
7. The dashboard's Nginx site needs `client_max_body_size 12m` for supplier files and pictures.
8. DNS: `merch` as a proxied record to the same target as the main site. Full TLS, HTTPS redirect on.
9. Cloudflare: no cache rule may cover `merch.pawtropolis.tech` except `/_app/immutable/*` and `/media/*`.

Check:

- [ ] `https://merch.pawtropolis.tech/dashboard` and `/auth/login` give 404
- [ ] `https://pawtropolis.tech/shop` gives 404
- [ ] `/cart` answers with `cache-control: private, no-store`
- [ ] A cookie of one host is not sent to the other
- [ ] An account that is not on the list gets 403 at `/dashboard/merch`
- [ ] The rate limit counts the visitor's address, not Cloudflare's: `XFF_DEPTH` is 2
- [ ] The bot, the dashboard and the handbook work as before

## 3. Backup

```cron
17 3 * * * cd /home/ubuntu/pawtropolis-tech && MERCH_DB_PATH=/home/ubuntu/pawtropolis-merch/live.db flock -n /tmp/merch-backup.lock node scripts/merch-backup.mjs /home/ubuntu/pawtropolis-merch/backups 30 >> /home/ubuntu/pawtropolis-merch/backup.log 2>&1
```

- [ ] Copies also go to another machine. A backup on the same disk is only half of one
- [ ] The pictures folder is copied too
- [ ] Restore was tried: stop both web processes, move the database and its `-wal` and `-shm` files away, copy the newest backup to `MERCH_DB_PATH`, start both. Then compare the number of orders with the last line of the backup log

After a restore, open the payment service and look for payments newer than the backup. Send their messages again from its dashboard.

## 4. Stripe

1. Test mode first (#00341): restricted test key, webhook to `https://merch.pawtropolis.tech/webhooks/stripe` with the events `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `refund.created`, `refund.updated`, `refund.failed`, `charge.dispute.created`, `charge.dispute.closed` and `payout.*`.
2. Pay, decline, let a session run out, refund a part, send a message twice. Compare the fee in **Earnings** with Stripe.
3. Live key and live webhook only in the live setup (#00371). The app refuses a key of the wrong mode.

## 5. Alerts

The Merch page and the number on its first tab show them. Nothing sends them to Discord or by mail yet.

| Alert                                                                        | Where it leads                  |
| ---------------------------------------------------------------------------- | ------------------------------- |
| Failed or incomplete sync, also an expired key, with the supplier's words    | The supplier                    |
| Payment page that ended without an answer from the payment service           | Orders, not paid                |
| Order on hold, package that needs attention, stopped job                     | The order, or Settings          |
| Package that should have arrived                                             | Orders, late                    |
| Bill missing two weeks after the order                                       | Orders, bill missing            |
| Refund that is not confirmed                                                 | Orders, refund not confirmed    |
| Price in the shop under the margin floor, supplier change, old exchange rate | Pricing, the supplier, Settings |

## 6. Go live

- [ ] A new, empty live database: `MERCH_DB_PATH=.../live.db`, `MERCH_MODE=live`. The test database cannot be reused
- [ ] Sample suppliers are not there, sample drawings are replaced by photos
- [ ] Samples were ordered, worn and washed (#00366)
- [ ] A small catalog, two or three products
- [ ] Automatic orders stay off
- [ ] The first order inside the country and the first one abroad are watched from payment to delivery (#00372)
- [ ] Then the link on the main site (#00373)

## Way back

1. Turn **Customers can order** off, then automatic orders off. Paid orders and incoming payment messages keep working.
2. If the shop itself is the problem: `pm2 stop pawtropolis-merch`. Messages of the payment service are lost only if it stays down for days.
3. To go back to an older release, deploy its tag. Do not restore an old database for that: it would lose orders. Database changes only add to the schema.
4. Go through every order that was open: paid, sent, not sent. Then turn things on again, one at a time.

## Every day while it runs

1. The task list on the Merch page is empty, or you know why not.
2. Payments at Stripe and orders in the shop match.
3. The backup log has a line from last night.
