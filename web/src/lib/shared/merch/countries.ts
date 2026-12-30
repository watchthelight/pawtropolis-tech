/**
 * Pawtropolis Tech -- web/src/lib/shared/merch/countries.ts
 * WHAT: Which address fields a country has, and the checks for them.
 * WHY: Not every country has a postal code or a state. Asking for one that does
 *      not exist stops a real order. The browser and the server use this file.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

interface AddressRule {
  postcode: "required" | "optional" | "none";
  postcodeLabel: string;
  pattern?: RegExp;
  example?: string;
  region: "required" | "optional" | "none";
  regionLabel: string;
  regions?: Record<string, string>;
}

const US: Record<string, string> = {
  AL: "Alabama",
  AK: "Alaska",
  AZ: "Arizona",
  AR: "Arkansas",
  CA: "California",
  CO: "Colorado",
  CT: "Connecticut",
  DE: "Delaware",
  DC: "District of Columbia",
  FL: "Florida",
  GA: "Georgia",
  HI: "Hawaii",
  ID: "Idaho",
  IL: "Illinois",
  IN: "Indiana",
  IA: "Iowa",
  KS: "Kansas",
  KY: "Kentucky",
  LA: "Louisiana",
  ME: "Maine",
  MD: "Maryland",
  MA: "Massachusetts",
  MI: "Michigan",
  MN: "Minnesota",
  MS: "Mississippi",
  MO: "Missouri",
  MT: "Montana",
  NE: "Nebraska",
  NV: "Nevada",
  NH: "New Hampshire",
  NJ: "New Jersey",
  NM: "New Mexico",
  NY: "New York",
  NC: "North Carolina",
  ND: "North Dakota",
  OH: "Ohio",
  OK: "Oklahoma",
  OR: "Oregon",
  PA: "Pennsylvania",
  PR: "Puerto Rico",
  RI: "Rhode Island",
  SC: "South Carolina",
  SD: "South Dakota",
  TN: "Tennessee",
  TX: "Texas",
  UT: "Utah",
  VT: "Vermont",
  VA: "Virginia",
  WA: "Washington",
  WV: "West Virginia",
  WI: "Wisconsin",
  WY: "Wyoming",
};
const CA: Record<string, string> = {
  AB: "Alberta",
  BC: "British Columbia",
  MB: "Manitoba",
  NB: "New Brunswick",
  NL: "Newfoundland and Labrador",
  NS: "Nova Scotia",
  NT: "Northwest Territories",
  NU: "Nunavut",
  ON: "Ontario",
  PE: "Prince Edward Island",
  QC: "Quebec",
  SK: "Saskatchewan",
  YT: "Yukon",
};
const AU: Record<string, string> = {
  ACT: "Australian Capital Territory",
  NSW: "New South Wales",
  NT: "Northern Territory",
  QLD: "Queensland",
  SA: "South Australia",
  TAS: "Tasmania",
  VIC: "Victoria",
  WA: "Western Australia",
};

const plain = (pattern: RegExp, example: string): AddressRule => ({
  postcode: "required",
  postcodeLabel: "Postal code",
  pattern,
  example,
  region: "none",
  regionLabel: "",
});

const RULES: Record<string, AddressRule> = {
  US: {
    postcode: "required",
    postcodeLabel: "ZIP code",
    pattern: /^\d{5}(-\d{4})?$/,
    example: "30303",
    region: "required",
    regionLabel: "State",
    regions: US,
  },
  CA: {
    postcode: "required",
    postcodeLabel: "Postal code",
    pattern: /^[ABCEGHJ-NPRSTVXY]\d[A-Z] ?\d[A-Z]\d$/i,
    example: "M5V 3L9",
    region: "required",
    regionLabel: "Province",
    regions: CA,
  },
  AU: {
    postcode: "required",
    postcodeLabel: "Postcode",
    pattern: /^\d{4}$/,
    example: "3000",
    region: "required",
    regionLabel: "State",
    regions: AU,
  },
  GB: { ...plain(/^[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}$/i, "SW1A 1AA"), postcodeLabel: "Postcode" },
  DE: plain(/^\d{5}$/, "10115"),
  AT: plain(/^\d{4}$/, "1010"),
  BE: plain(/^\d{4}$/, "1000"),
  CH: plain(/^\d{4}$/, "8001"),
  DK: plain(/^\d{4}$/, "1050"),
  ES: plain(/^\d{5}$/, "28001"),
  FI: plain(/^\d{5}$/, "00100"),
  FR: plain(/^\d{5}$/, "75001"),
  IT: plain(/^\d{5}$/, "00118"),
  NL: plain(/^\d{4} ?[A-Z]{2}$/i, "1012 AB"),
  NO: plain(/^\d{4}$/, "0150"),
  PL: plain(/^\d{2}-\d{3}$/, "00-001"),
  PT: plain(/^\d{4}-\d{3}$/, "1000-001"),
  SE: plain(/^\d{3} ?\d{2}$/, "111 22"),
  NZ: plain(/^\d{4}$/, "6011"),
  JP: { ...plain(/^\d{3}-?\d{4}$/, "100-0001"), region: "required", regionLabel: "Prefecture" },
  HK: { postcode: "none", postcodeLabel: "", region: "optional", regionLabel: "District" },
  AE: { postcode: "none", postcodeLabel: "", region: "required", regionLabel: "Emirate" },
};
const ANY: AddressRule = {
  postcode: "optional",
  postcodeLabel: "Postal code, if there is one",
  region: "optional",
  regionLabel: "State or region, if there is one",
};

export function addressRule(country: string): AddressRule {
  return RULES[country] ?? ANY;
}

const names = new Intl.DisplayNames(["en"], { type: "region" });
export function countryName(code: string): string {
  return /^[A-Z]{2}$/.test(code) ? (names.of(code) ?? code) : code;
}

export interface Address {
  name: string;
  line1: string;
  line2: string;
  city: string;
  region: string;
  postcode: string;
  country: string;
  phone: string;
}

/** Trims, and brings codes into one form, so one address has one fingerprint. */
export function normalizeAddress(raw: Address): Address {
  const clean = (text: string) => text.normalize("NFC").replace(/\s+/g, " ").trim();
  const country = clean(raw.country).toUpperCase();
  const rule = addressRule(country);
  let region = rule.region === "none" ? "" : clean(raw.region);
  if (rule.regions && !(region in rule.regions)) {
    const wanted = region.toLowerCase();
    region =
      Object.keys(rule.regions).find(
        (code) => code.toLowerCase() === wanted || rule.regions![code]!.toLowerCase() === wanted
      ) ?? region;
  }
  return {
    name: clean(raw.name),
    line1: clean(raw.line1),
    line2: clean(raw.line2),
    city: clean(raw.city),
    region,
    postcode: rule.postcode === "none" ? "" : clean(raw.postcode).toUpperCase(),
    country,
    phone: clean(raw.phone),
  };
}

export type AddressErrors = Partial<Record<keyof Address, string>>;

/** Expects a normalized address. The country itself is checked against the open markets elsewhere. */
export function checkAddress(address: Address, phoneNeeded = false): AddressErrors {
  const errors: AddressErrors = {};
  const rule = addressRule(address.country);
  const need = (field: keyof Address, message: string, max: number) => {
    if (!address[field]) errors[field] = message;
    else if (address[field].length > max) errors[field] = `Use at most ${max} characters`;
  };
  if (!/^[A-Z]{2}$/.test(address.country)) errors.country = "Choose a country";
  need("name", "Enter the name of the person who receives it", 100);
  need("line1", "Enter the street and number", 120);
  need("city", "Enter the city", 80);
  if (address.line2.length > 120) errors.line2 = "Use at most 120 characters";
  if (rule.region === "required" && !address.region)
    errors.region = `Enter the ${rule.regionLabel.toLowerCase()}`;
  else if (rule.regions && address.region && !(address.region in rule.regions))
    errors.region = `Choose a ${rule.regionLabel.toLowerCase()} from the list`;
  else if (address.region.length > 80) errors.region = "Use at most 80 characters";
  if (rule.postcode === "required" && !address.postcode)
    errors.postcode = `Enter the ${rule.postcodeLabel.toLowerCase()}`;
  else if (address.postcode && rule.pattern && !rule.pattern.test(address.postcode))
    errors.postcode = `Write it like ${rule.example}`;
  else if (address.postcode.length > 16) errors.postcode = "Use at most 16 characters";
  if (phoneNeeded && !address.phone)
    errors.phone = "The carrier needs a phone number for this country";
  else if (address.phone && !/^\+?[\d\s().-]{6,24}$/.test(address.phone))
    errors.phone = "Write it like +1 404 555 0100";
  return errors;
}
