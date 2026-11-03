import assert from "node:assert/strict";
import test from "node:test";
import {
  certificateNumberMiddleSchema, certificateSequenceNumberSchema,
  certificateRomanMonth, certificatePeriod, formatCertificateNumber,
} from "../src/lib/certificates/numbering.ts";

test("all twelve months map to strict Roman month numbers", () => {
  assert.deepEqual(Array.from({ length: 12 }, (_, index) => certificateRomanMonth(index + 1)),
    ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"]);
  for (const month of [0, 13, -1, 1.5, NaN, Infinity, "6", null, undefined]) {
    assert.throws(() => certificateRomanMonth(month), RangeError);
  }
});

test("numbering periods use Jakarta time across month and year boundaries", () => {
  assert.deepEqual(certificatePeriod("2026-05-31T16:59:59.999Z"), { month: "V", year: 2026 });
  assert.deepEqual(certificatePeriod("2026-05-31T17:00:00Z"), { month: "VI", year: 2026 });
  assert.deepEqual(certificatePeriod(new Date("2026-12-31T16:59:59.999Z")), { month: "XII", year: 2026 });
  assert.deepEqual(certificatePeriod("2026-12-31T17:00:00.123456+00:00"), { month: "I", year: 2027 });
  assert.deepEqual(certificatePeriod("2027-01-01T00:00:00+07:00"), { month: "I", year: 2027 });
  for (const instant of [new Date(NaN), "2026-10-30", "2026-10-30T12:00:00", "bad", null, 0, "0999-01-01T00:00:00Z"]) {
    assert.throws(() => certificatePeriod(instant), RangeError);
  }
});

test("middle accepts only the static slash-bounded value and rejects dynamic wrappers and controls", () => {
  assert.equal(certificateNumberMiddleSchema.parse("  /STT/421.2-SDIT FILA/  "), "/STT/421.2-SDIT FILA/");
  assert.equal(certificateNumberMiddleSchema.parse(`/${"x".repeat(98)}/`).length, 100);
  for (const value of ["", " ", "//", "/ /", "/\u00a0/", "/\u2000/", "/\ufeff/", "///", "STT/421.2-SDIT FILA", "/STT", "STT/", "(1)/STT/(VI/2026)",
    "/STT/(VI/2026)/", `/STT/${"x".repeat(100)}/`, "/STT/\n", "/STT/\t", "/STT/\0", "/STT/\u007f", null, 1]) {
    assert.equal(certificateNumberMiddleSchema.safeParse(value).success, false, String(value));
  }
});

test("sequence validation preserves bigint precision and does not allow fabricated forms", () => {
  for (const value of ["1", "9007199254740993", "9223372036854775807"]) {
    assert.equal(certificateSequenceNumberSchema.parse(value), value);
  }
  for (const value of ["0", "01", "-1", "+1", "1.0", "1e2", " 1", "1 ", "9223372036854775808", "10000000000000000000", 1, null]) {
    assert.equal(certificateSequenceNumberSchema.safeParse(value).success, false, String(value));
  }
});

test("certificate number combines the stable sequence with the current click's Jakarta period", () => {
  assert.equal(formatCertificateNumber("1", "/STT/421.2-SDIT FILA/", "2026-06-20T03:00:00Z"), "1/STT/421.2-SDIT FILA/VI/2026");
  assert.equal(formatCertificateNumber("9007199254740993", "/STT/421.2-SDIT FILA/", "2026-10-30T03:00:00Z"), "9007199254740993/STT/421.2-SDIT FILA/X/2026");
  assert.equal(formatCertificateNumber("1", "/STT/421.2-SDIT FILA/", "2026-11-01T00:00:00+07:00"), "1/STT/421.2-SDIT FILA/XI/2026");
  assert.throws(() => formatCertificateNumber("0", "/STT/", "2026-06-20T03:00:00Z"));
  assert.throws(() => formatCertificateNumber("1", "(1)/STT/(VI/2026)", "2026-06-20T03:00:00Z"));
});
