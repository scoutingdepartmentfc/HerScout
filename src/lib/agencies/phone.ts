import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js";

/** Phones are stored in E.164 (+34612345678) and shown formatted (+34 612 345 678). */
export function toE164(input: string | null | undefined, country?: string | null): string | null {
  const p = parsePhoneNumberFromString(String(input || ""), (country || undefined) as CountryCode | undefined);
  return p?.isPossible() ? p.number : null;
}

export function formatPhone(e164: string | null | undefined): string {
  return parsePhoneNumberFromString(String(e164 || ""))?.formatInternational() || String(e164 || "");
}

export const telUrl = (e164: string) => `tel:${e164}`;
export const whatsappUrl = (e164: string) => `https://wa.me/${e164.replace(/\D/g, "")}`;
