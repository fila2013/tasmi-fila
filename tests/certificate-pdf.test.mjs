import assert from "node:assert/strict";
import test from "node:test";
import { CERTIFICATE_DPI, certificatePixels } from "../src/lib/certificates/pdf.ts";
import { certificateModel } from "../src/lib/certificates/model.ts";

const settings = {
  school_name: "SDIT FITRAH INSANI LANGKAPURA", school_tagline: "Qur’ani, Cerdas & Mandiri",
  certificate_number_prefix: "/STT/421.2-SDIT FILA/", certificate_city: "Bandar Lampung",
  headmaster_name: "Ade Erma Agustina, M.Pd.", headmaster_nik: "2017072212008",
  quran_coordinator_name: "Ida Fithriyana ABM, S.Pd.I.", quran_coordinator_nik: "2017072212011",
  paper_size: "A4",
};
const single = {
  student_name: "Jihan Almira Putri Dhafian", tasmi_date: "2026-10-07", juz_details: [30], is_mutqin: false,
  score_fashohah: 89, score_tajwid: 89, score_kelancaran: 90, score_kompilasi: 89,
  school_class: { name: "Kelas 6", color_code: "#8815a8", is_active: true },
};

test("300 dpi raster dimensions cover the declared A4 and F4 physical page sizes", () => {
  assert.equal(CERTIFICATE_DPI, 300);
  assert.deepEqual(certificatePixels("A4"), { width: 2480, height: 3508 });
  assert.deepEqual(certificatePixels("F4"), { width: 2480, height: 3898 });
  // At most half a raster pixel is lost to rounding, for either physical dimension.
  const a4 = certificatePixels("A4");
  const f4 = certificatePixels("F4");
  for (const [pixels, millimetres] of [[a4.width, 210], [a4.height, 297], [f4.width, 210], [f4.height, 330]]) {
    assert.ok(Math.abs(pixels / millimetres * 25.4 - 300) < 0.061);
  }
});

test("unknown or prototype-key paper sizes fail rather than generating a NaN or zero-sized canvas", () => {
  for (const paper of [undefined, null, "", "a4", "A3", "Letter", "constructor", "toString", "__proto__", [], {}]) {
    assert.throws(() => certificatePixels(paper), /Ukuran kertas tidak valid/);
  }
});

test("single-Juz model uses the class frame, event date and each individual score predicate", () => {
  const model = certificateModel(single, settings);
  assert.equal(model.color, "#8815a8");
  assert.equal(model.dates.gregorian, "07 Oktober 2026");
  assert.equal(model.dates.hijri, "26 Rabiul Akhir 1448 Hijriyah");
  assert.match(model.achievement, /hafalan juz 30/);
  assert.deepEqual(model.scores.map(({ value, predicate }) => [value, predicate]), [
    [89, "Jayyid"], [89, "Jayyid"], [90, "Jayyid Jiddan"], [89, "Jayyid"],
  ]);
  assert.equal(model.number, "Otomatis saat PDF dibuat");
  assert.equal(certificateModel(single, settings, "197/STT/421.2-SDIT FILA/X/2026").number, "197/STT/421.2-SDIT FILA/X/2026");
});

test("father name remains outside certificate content while the student's original name is preserved", () => {
  const original = certificateModel(single, settings);
  for (const father_name of [null, "Ahmad Fathurrahman"]) {
    const model = certificateModel({ ...single, father_name }, settings);
    assert.equal(model.studentName, single.student_name);
    assert.deepEqual(model, original);
    assert.doesNotMatch(JSON.stringify(model), /Ahmad Fathurrahman|father_name/);
  }
});

test("Mutqin model overrides any class frame and uses sorted multiple Juz without mutating stored data", () => {
  const mutqin = { ...single, student_name: "Khayna Najwa Putri Yansyah", is_mutqin: true,
    tasmi_date: "2026-06-20", juz_details: [30, 28, 29],
    score_fashohah: 93, score_tajwid: 92, score_kelancaran: 93, score_kompilasi: 93,
  };
  const before = JSON.stringify({ mutqin, settings });
  const model = certificateModel(mutqin, settings);
  assert.equal(model.color, "#49501f");
  assert.match(model.achievement, /3 juz \(28, 29, 30\)/);
  assert.equal(model.dates.hijri, "05 Muharram 1448 Hijriyah");
  // This average is 92.75, but certificate rows retain each actual score's predicate.
  assert.deepEqual(model.scores.map(({ predicate }) => predicate), ["Mumtaz", "Jayyid Jiddan", "Mumtaz", "Mumtaz"]);
  assert.equal(JSON.stringify({ mutqin, settings }), before);
});

test("print model rejects corrupt score/date/Juz values rather than substituting misleading defaults", () => {
  for (const corrupted of [
    { tasmi_date: "2026-02-30" }, { score_tajwid: 85 }, { score_kelancaran: 95.5 },
    { juz_details: [29, 30] }, { juz_details: [] }, { school_class: { ...single.school_class, color_code: "red" } },
  ]) {
    assert.throws(() => certificateModel({ ...single, ...corrupted }, settings));
  }
});
