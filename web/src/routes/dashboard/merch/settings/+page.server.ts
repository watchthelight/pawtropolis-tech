// SPDX-License-Identifier: LicenseRef-ANW-1.0
import { requireMerch } from "$lib/server/merch/access";
import { recentAudit } from "$lib/server/merch/audit";
import { merchDbPath, merchMode, shopOrigin, stripeConfig } from "$lib/server/merch/config";
import { amount, attempt, flag, percent, text } from "$lib/server/merch/form";
import { addRate, listRates, rateIsOld } from "$lib/server/merch/fx";
import { listMails } from "$lib/server/merch/mail";
import { checkoutBlockers } from "$lib/server/merch/orders";
import { paymentProvider } from "$lib/server/merch/payments";
import { openJobs } from "$lib/server/merch/queue";
import {
  getSettings,
  POLICY_PAGES,
  saveSettings,
  type PolicyPage,
} from "$lib/server/merch/settings";
import {
  SCENARIO_LABELS,
  SCENARIOS,
  sampleScenario,
  setSampleScenario,
  type SampleScenario,
} from "$lib/server/merch/suppliers/sample";
import { runJobs } from "$lib/server/merch/worker";
import { isCurrency, parseRate } from "$lib/shared/merch/money";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = ({ locals }) => {
  requireMerch(locals);
  return {
    settings: getSettings(),
    pages: POLICY_PAGES,
    blockers: checkoutBlockers(),
    setup: {
      mode: merchMode(),
      database: merchDbPath() !== null,
      shop: shopOrigin(),
      payments: paymentProvider()?.key ?? null,
      stripe: stripeConfig() !== null,
    },
    rates: listRates().map((rate) => ({ ...rate, old: rateIsOld(rate) })),
    jobs: openJobs(),
    mails: listMails().slice(0, 30),
    log: recentAudit(60),
    scenarios:
      merchMode() === "test" ? SCENARIOS.map((key) => ({ key, label: SCENARIO_LABELS[key] })) : [],
    scenario: sampleScenario(),
  };
};

type Event = Parameters<NonNullable<Actions[string]>>[0];
const act =
  (work: (form: FormData, actor: string) => string | Promise<string>) => async (event: Event) => {
    const actor = requireMerch(event.locals).id;
    const form = await event.request.formData();
    return attempt(() => work(form, actor));
  };

export const actions: Actions = {
  switches: act((form, actor) => {
    const [checkoutOpen, automaticOrders] = [
      flag(form, "checkoutOpen"),
      flag(form, "automaticOrders"),
    ];
    if (automaticOrders && !getSettings().automaticOrders && !flag(form, "sure"))
      throw new Error("Tick the second box to switch automatic orders on");
    saveSettings({ checkoutOpen, automaticOrders }, actor);
    return "Switches saved";
  }),
  money: act((form, actor) => {
    const [floor, target] = [
      percent(form, "marginFloorPpm", "Margin floor"),
      percent(form, "marginTargetPpm", "Target margin"),
    ];
    if (floor > target) throw new Error("The floor is above the target");
    saveSettings(
      {
        feePpm: percent(form, "feePpm", "Card fee"),
        feeFixed: amount(form, "feeFixed", "Fixed fee"),
        feeForeignPpm: percent(form, "feeForeignPpm", "Foreign card fee"),
        packagingCost: amount(form, "packagingCost", "Packaging"),
        marginFloorPpm: floor,
        marginTargetPpm: target,
      },
      actor
    );
    return "Saved. Old orders keep the numbers they were sold with.";
  }),
  seller: act((form, actor) => {
    const timeZone = text(form, "timeZone", 60);
    try {
      new Intl.DateTimeFormat("en-US", { timeZone });
    } catch {
      throw new Error("This time zone is not known. Use a name like America/New_York");
    }
    const supportEmail = text(form, "supportEmail", 200);
    if (supportEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(supportEmail))
      throw new Error("The support address is not an e-mail address");
    saveSettings({ timeZone, sellerName: text(form, "sellerName", 120), supportEmail }, actor);
    return "Saved";
  }),
  policy: act((form, actor) => {
    const page = text(form, "page") as PolicyPage;
    if (!POLICY_PAGES.includes(page)) throw new Error("There is no such page");
    const { policies } = getSettings();
    saveSettings(
      {
        policies: {
          ...policies,
          [page]: { text: text(form, "text", 20_000), approved: flag(form, "approved") },
        },
      },
      actor
    );
    return `The ${page} page is saved`;
  }),
  rate: act((form, actor) => {
    const currency = text(form, "currency").toUpperCase();
    const rate = parseRate(text(form, "rate"));
    const asOf = Date.parse(text(form, "asOf"));
    if (!isCurrency(currency) || currency === "USD") throw new Error("This currency is not known");
    if (!rate) throw new Error("Write the rate like 0.7312");
    if (Number.isNaN(asOf) || asOf > Date.now()) throw new Error("Choose the day the rate is from");
    if (!text(form, "source")) throw new Error("Write where the rate comes from");
    addRate({ currency, rate, source: text(form, "source", 200), as_of: asOf }, actor);
    return `1 ${currency} is ${rate} USD`;
  }),
  jobs: act(async () => `${await runJobs()} jobs done`),
  scenario: act((form) => {
    const key = text(form, "scenario") as SampleScenario;
    if (merchMode() !== "test" || !SCENARIOS.includes(key))
      throw new Error("There is no such situation");
    setSampleScenario(key);
    return `Sample supplier: ${SCENARIO_LABELS[key]}`;
  }),
};
