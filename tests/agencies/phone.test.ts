import { test } from "node:test";
import assert from "node:assert/strict";
import { formatPhone, toE164, whatsappUrl } from "../../src/lib/agencies/phone.ts";

test("phones: stored in E.164", () => {
  assert.equal(toE164("612 34 56 78", "ES"), "+34612345678");
  assert.equal(toE164("+44 7911 123456"), "+447911123456");
  assert.equal(toE164("0034 612345678", "ES"), "+34612345678");
  assert.equal(toE164("612345678"), null); // no prefix and no country
  assert.equal(toE164("123", "ES"), null);
  assert.equal(toE164("", "ES"), null);
});

test("phones: shown formatted, WhatsApp link with digits only", () => {
  assert.equal(formatPhone("+34612345678"), "+34 612 34 56 78");
  assert.equal(whatsappUrl("+34612345678"), "https://wa.me/34612345678");
});
