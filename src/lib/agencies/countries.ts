import { getCountries, getCountryCallingCode, parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js";
import { COUNTRY_ISO_MAP } from "@/components/scouting/Bandera";

export interface Country {
  name: string;
  iso: CountryCode;
  dial: string; // "+34"
}

const HOME_NATIONS = ["England", "Scotland", "Wales", "Northern Ireland"];

/** Countries by the names the app uses, so the flags match. The UK goes as its four nations, like in football. */
export const COUNTRIES: Country[] = (() => {
  const names = new Intl.DisplayNames(["en"], { type: "region" });
  const fix: Record<string, string> = { TR: "Turkey", BA: "Bosnia and Herzegovina", US: "United States" };
  const out: Country[] = [];
  for (const iso of getCountries()) {
    const dial = `+${getCountryCallingCode(iso)}`;
    if (iso === "GB") for (const name of HOME_NATIONS) out.push({ name, iso, dial });
    else out.push({ name: fix[iso] || names.of(iso) || iso, iso, dial });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
})();

export const countryByName = (name: string | null | undefined): Country | undefined => {
  if (!name) return undefined;
  const exact = COUNTRIES.find((c) => c.name === name);
  if (exact) return exact;
  const iso = COUNTRY_ISO_MAP[name]?.slice(0, 2).toUpperCase();
  return COUNTRIES.find((c) => c.iso === iso);
};

/** Country of a stored phone, for its flag and prefix. */
export function phoneCountry(e164: string | null | undefined): Country | undefined {
  const p = parsePhoneNumberFromString(String(e164 || ""));
  if (!p) return undefined;
  return COUNTRIES.find((c) => c.iso === p.country) || COUNTRIES.find((c) => c.dial === `+${p.countryCallingCode}`);
}

export const flagOf = (c: Country | undefined) =>
  c ? `https://flagcdn.com/w40/${c.name === "England" ? "gb-eng" : c.name === "Scotland" ? "gb-sct" : c.name === "Wales" ? "gb-wls" : c.name === "Northern Ireland" ? "gb-nir" : c.iso.toLowerCase()}.png` : null;
