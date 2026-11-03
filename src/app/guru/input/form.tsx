"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { useController, useForm, useWatch, type Control } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { SCORE_FIELDS, scoreAverage, scorePredicate, tasmiInputSchema, type TasmiInput, type TasmiFormState } from "@/lib/tasmi/validation";
import { createTasmiBookingSchema, createTasmiTimeSchema, initialSlotTime } from "@/lib/tasmi/slots";
import { TimeCombobox } from "./time-combobox";
import { loadTasmiAvailabilityAction, submitTasmiAction } from "./actions";

type SchoolClass = { id: string; name: string; color_code: string };
type Props = { classes: SchoolClass[]; initialDateTime: { date: string; time: string } };
const inputStyle = "mt-2 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-3 text-sm text-slate-900 outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/15 disabled:bg-slate-50";
const sectionStyle = "rounded-2xl border border-slate-200 bg-white p-5 sm:p-7";
const fieldNames = ["student_name", "father_name", "class_id", "tasmi_date", "tasmi_time", "juz_details", "is_mutqin", ...SCORE_FIELDS.map((field) => field.key)] as const;
const subscribeToHydration = () => () => undefined;

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? <p id={id} role="alert" className="mt-2 text-xs leading-5 text-red-700">{message}</p> : null;
}

function ScoreInput({ control, name, label, message }: { control: Control<TasmiInput>; name: typeof SCORE_FIELDS[number]["key"]; label: string; message?: string }) {
  const { field: { value, onChange, onBlur, ref, name: fieldName } } = useController({ control, name });
  const predicate = Number.isInteger(value) ? scorePredicate(value) : null;
  return <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4">
    <label htmlFor={name} className="text-sm font-semibold text-slate-800">{label}</label>
    <input id={name} name={fieldName} ref={ref} type="number" inputMode="numeric" min={86} max={95} step={1} autoComplete="off"
      value={Number.isFinite(value) ? value : ""} onBlur={onBlur} onChange={(event) => onChange(event.target.valueAsNumber)}
      aria-required="true" aria-invalid={Boolean(message)} aria-describedby={`scores-help ${name}-predicate${message ? ` ${name}-error` : ""}`} className={inputStyle} />
    <p id={`${name}-predicate`} className={`mt-2 text-xs font-medium ${predicate ? "text-emerald-800" : "text-slate-400"}`} aria-live="polite">Predikat: {predicate ?? "—"}</p>
    <FieldError id={`${name}-error`} message={message} />
  </div>;
}

export function TasmiInputForm({ classes, initialDateTime }: Props) {
  const router = useRouter();
  // Inputs require RHF handlers. Keep the server-rendered form locked until hydration.
  const ready = useSyncExternalStore(subscribeToHydration, () => true, () => false);
  const inFlight = useRef(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<TasmiFormState>({});
  const [savedStudent, setSavedStudent] = useState("");
  const [juzNotice, setJuzNotice] = useState("");
  const [availability, setAvailability] = useState<{ date: string; times: string[]; requestKey: number; error?: string } | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const defaults = {
    student_name: "", father_name: "", class_id: "", tasmi_date: initialDateTime.date, tasmi_time: initialSlotTime(initialDateTime.time),
    is_mutqin: false, juz_details: [30],
  };
  const { register, control, handleSubmit, reset, setError, clearErrors, trigger, formState: { errors, isSubmitting } } = useForm<TasmiInput>({
    resolver: (values, context, options) => zodResolver(createTasmiBookingSchema(availability?.date === values.tasmi_date ? availability.times : []))(values, context, options), defaultValues: defaults,
  });
  const selectedDate = useWatch({ control, name: "tasmi_date" });
  const selectedTime = useWatch({ control, name: "tasmi_time" });
  const { field: timeField } = useController({ control, name: "tasmi_time" });
  const validDate = tasmiInputSchema.shape.tasmi_date.safeParse(selectedDate).success;
  const availabilityCurrent = availability?.date === selectedDate && availability.requestKey === refreshKey;
  const slotsReady = availabilityCurrent && !availability?.error;
  const occupiedTimes = slotsReady ? availability.times : [];
  const timeValidation = createTasmiTimeSchema(occupiedTimes).safeParse(selectedTime);
  const timeError = slotsReady ? (selectedTime && !timeValidation.success ? timeValidation.error.issues[0]?.message : errors.tasmi_time?.message) : undefined;

  useEffect(() => {
    if (!tasmiInputSchema.shape.tasmi_date.safeParse(selectedDate).success) return;
    let active = true;
    void loadTasmiAvailabilityAction(selectedDate).then((result) => {
      if (active) setAvailability({ ...result, date: selectedDate, requestKey: refreshKey });
    }).catch(() => {
      if (active) setAvailability({ date: selectedDate, requestKey: refreshKey, times: [], error: "Jadwal belum dapat dimuat. Coba muat ulang jadwal sebelum mengirim data." });
    });
    return () => { active = false; };
  }, [selectedDate, refreshKey]);

  useEffect(() => {
    if (slotsReady && selectedTime) void trigger("tasmi_time");
  }, [availability, slotsReady, selectedTime, trigger]);
  const { field: { value: juzValues, onChange: changeJuz, onBlur: blurJuz, name: juzName, ref: juzRef } } = useController({ name: "juz_details", control });
  const { field: { value: isMutqin, onChange: changeMutqin, onBlur: blurMutqin, name: mutqinName, ref: mutqinRef } } = useController({ name: "is_mutqin", control });
  const scores = useWatch({ control, name: ["score_fashohah", "score_tajwid", "score_kelancaran", "score_kompilasi"] });
  const average = scoreAverage(scores);
  const averageLabel = average === null ? null : scorePredicate(average);
  const busy = saving || isSubmitting;
  const juzError = errors.juz_details?.message ?? errors.juz_details?.root?.message;

  function changeTime(value: string) {
    timeField.onChange(value);
    clearErrors("tasmi_time");
    // A rejected slot belongs to the previous attempt, not the newly edited time.
    if (feedback.fieldErrors?.tasmi_time) setFeedback({});
  }

  async function submit(values: TasmiInput) {
    if (inFlight.current) return;
    if (!slotsReady) {
      setFeedback({ error: "Tunggu hingga jadwal tanggal pilihan berhasil dimuat sebelum mengirim data." });
      return;
    }
    inFlight.current = true;
    setSaving(true);
    setFeedback({});
    clearErrors();
    try {
      const result = await submitTasmiAction(values);
      setFeedback(result);
      if (result.fieldErrors) {
        for (const key of fieldNames) {
          const message = result.fieldErrors[key]?.[0];
          if (message) setError(key, { type: "server", message });
        }
      }
      // Refresh after success or a race rejection so occupied options reflect the server.
      setRefreshKey((key) => key + 1);
      if (result.success && result.recordId) {
        setSavedStudent(values.student_name);
        reset({ ...defaults, class_id: values.class_id, tasmi_date: values.tasmi_date, tasmi_time: "",
          score_fashohah: undefined, score_tajwid: undefined, score_kelancaran: undefined, score_kompilasi: undefined });
        setJuzNotice("");
        router.refresh();
      }
    } catch {
      setFeedback({ error: "Konfirmasi penyimpanan belum diterima. Periksa data terbaru di dashboard sebelum mengirim ulang agar tidak terjadi duplikasi." });
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  function setMutqin(checked: boolean) {
    changeMutqin(checked);
    if (!checked && juzValues.length > 1) {
      const retained = Math.min(...juzValues);
      changeJuz([retained]);
      setJuzNotice(`Mode satu Juz aktif. Juz ${retained} dipertahankan; periksa kembali pilihan Juz sebelum menyimpan.`);
    } else setJuzNotice("");
  }

  return <form noValidate aria-busy={!ready || busy} onSubmit={(event) => { void handleSubmit(submit, () => setFeedback({ error: "Periksa isian yang ditandai sebelum mengirim data." }))(event); }} className="mt-8 max-w-5xl space-y-5">
    <noscript><p role="alert" className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">Aktifkan JavaScript untuk menggunakan formulir dan validasi nilai otomatis.</p></noscript>
    {feedback.success && <div role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-sm leading-7 text-emerald-900">
      <p className="font-semibold">{savedStudent} berhasil dicatat.</p>
      <p>{feedback.success}</p>
      <Link href="/guru" prefetch={false} className="mt-2 inline-block font-semibold underline underline-offset-4">Lihat data terbaru di dashboard</Link>
    </div>}
    {feedback.error && <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm leading-7 text-red-900">
      <p>{feedback.error}</p>
      <Link href="/guru" prefetch={false} className="mt-2 inline-block font-semibold underline underline-offset-4">Periksa dashboard dan status sesi</Link>
    </div>}
    <fieldset disabled={!ready || busy} className="min-w-0 space-y-5 disabled:opacity-70">
      <legend className="sr-only">Formulir data Tasmi’ siswa</legend>
      <section className={sectionStyle} aria-labelledby="student-title">
        <div className="flex items-center gap-3"><span aria-hidden="true" className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-50 text-xs font-bold text-emerald-800">01</span><h2 id="student-title" className="text-lg font-semibold text-slate-900">Data siswa & waktu Tasmi’</h2></div>
        <div className="mt-6 grid gap-5 sm:grid-cols-2">
          <div><label htmlFor="student-name" className="text-sm font-medium text-slate-700">Nama lengkap siswa</label>
            <input id="student-name" autoComplete="off" maxLength={150} aria-required="true" aria-invalid={Boolean(errors.student_name)} aria-describedby={errors.student_name ? "student-name-error" : undefined} className={inputStyle} {...register("student_name")} />
            <FieldError id="student-name-error" message={errors.student_name?.message} />
            <div className="mt-5"><label htmlFor="father-name" className="text-sm font-medium text-slate-700">Nama Ayah (Opsional)</label>
              <input id="father-name" autoComplete="off" maxLength={150} aria-invalid={Boolean(errors.father_name)} aria-describedby={errors.father_name ? "father-name-error" : undefined} className={inputStyle} {...register("father_name")} />
              <FieldError id="father-name-error" message={errors.father_name?.message} /></div>
          </div>
          <div><label htmlFor="student-class" className="text-sm font-medium text-slate-700">Kelas</label>
            <select id="student-class" aria-required="true" aria-invalid={Boolean(errors.class_id)} aria-describedby={errors.class_id ? "student-class-error" : undefined} className={inputStyle} {...register("class_id")}>
              <option value="">Pilih kelas siswa</option>{classes.map((schoolClass) => <option key={schoolClass.id} value={schoolClass.id}>{schoolClass.name}</option>)}
            </select><FieldError id="student-class-error" message={errors.class_id?.message} /></div>
          <div><label htmlFor="tasmi-date" className="text-sm font-medium text-slate-700">Tanggal Tasmi’ (Masehi)</label>
            <input id="tasmi-date" type="date" min="1000-01-01" max="9999-12-31" aria-required="true" aria-invalid={Boolean(errors.tasmi_date)} aria-describedby={errors.tasmi_date ? "tasmi-date-error" : undefined} className={inputStyle} {...register("tasmi_date", { onChange: () => { setAvailability(null); clearErrors("tasmi_time"); if (feedback.fieldErrors?.tasmi_time) setFeedback({}); } })} />
            <FieldError id="tasmi-date-error" message={errors.tasmi_date?.message} /></div>
          <div><label htmlFor="tasmi-time" className="text-sm font-medium text-slate-700">Waktu Tasmi’ (WIB)</label>
            <TimeCombobox key={`${selectedDate}:${refreshKey}`} value={timeField.value} name={timeField.name} onChange={changeTime} onBlur={timeField.onBlur} inputRef={timeField.ref}
              occupiedTimes={occupiedTimes} disabled={!ready || busy || !slotsReady} error={timeError} inputStyle={inputStyle} />
            <p id="tasmi-time-help" className="mt-2 text-xs leading-6 text-slate-500">Ketik HH:mm atau pilih dari daftar. Wajib kelipatan 5 menit. Setiap sesi berlangsung 40 menit; waktu yang bentrok tidak tersedia.</p>
            <FieldError id="tasmi-time-error" message={timeError} /></div>
        </div>
        <div aria-live="polite" className="mt-5 rounded-xl bg-slate-50 p-4 text-xs leading-6 text-slate-600">
          {!validDate ? <p>Pilih tanggal Masehi yang valid untuk memeriksa jadwal.</p> : !availabilityCurrent ? <p role="status">Memuat jadwal tanggal pilihan…</p> : availability.error ? <div><p role="alert" className="text-red-800">{availability.error}</p><button type="button" onClick={() => setRefreshKey((key) => key + 1)} className="mt-2 font-semibold text-emerald-800 underline">Muat ulang jadwal</button></div> : <>
            <p className="font-semibold text-slate-700">{occupiedTimes.length ? `${occupiedTimes.length} sesi sudah terdaftar pada tanggal ini.` : "Belum ada sesi pada tanggal ini."}</p>
            {occupiedTimes.length > 0 && <p className="mt-1 break-words">Jam mulai terisi (WIB): {occupiedTimes.map((time) => time.slice(0, 5)).join(", ")}.</p>}
            <button type="button" onClick={() => setRefreshKey((key) => key + 1)} className="mt-2 font-semibold text-emerald-800 underline">Perbarui jadwal</button>
          </>}
        </div>
      </section>
      <section className={sectionStyle} aria-labelledby="juz-title">
        <div className="flex items-center gap-3"><span aria-hidden="true" className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-50 text-xs font-bold text-emerald-800">02</span><h2 id="juz-title" className="text-lg font-semibold text-slate-900">Capaian hafalan</h2></div>
        <label className="mt-6 flex cursor-pointer items-start gap-3 rounded-xl border border-emerald-100 bg-emerald-50/60 p-4">
          <input type="checkbox" name={mutqinName} ref={mutqinRef} onBlur={blurMutqin} checked={isMutqin} onChange={(event) => setMutqin(event.target.checked)} className="mt-1 h-4 w-4 shrink-0 accent-emerald-800" aria-describedby="mutqin-help" />
          <span><span className="block text-sm font-semibold text-slate-900">Mutqin</span><span id="mutqin-help" className="mt-1 block text-xs leading-6 text-slate-600">Aktifkan untuk memilih satu atau beberapa Juz dalam satu Tasmi’.</span></span>
        </label>
        {isMutqin ? <fieldset className="mt-5" aria-describedby={juzError ? "juz-help juz-error" : "juz-help"} aria-invalid={Boolean(juzError)}>
          <legend className="text-sm font-medium text-slate-700">Pilih Juz yang diuji</legend>
          <p id="juz-help" className="mt-1 text-xs leading-6 text-slate-500">Pilih minimal satu Juz. Setiap Juz cukup dicentang sekali.</p>
          <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-6">{Array.from({ length: 30 }, (_, index) => index + 1).map((juz) => {
            const checked = juzValues.includes(juz);
            return <label key={juz} className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-3 text-sm ${checked ? "border-emerald-700 bg-emerald-50 font-semibold text-emerald-900" : "border-slate-200 text-slate-600"}`}>
              <input ref={juz === 1 ? juzRef : undefined} type="checkbox" checked={checked} aria-label={`Juz ${juz}`} onBlur={blurJuz} onChange={(event) => changeJuz(event.target.checked ? [...juzValues, juz].sort((a, b) => a - b) : juzValues.filter((value) => value !== juz))} className="h-4 w-4 accent-emerald-800" />Juz {juz}
            </label>;
          })}</div>
        </fieldset> : <div className="mt-5 max-w-sm"><label htmlFor="single-juz" className="text-sm font-medium text-slate-700">Juz yang diuji</label>
          <select id="single-juz" name={juzName} ref={juzRef} onBlur={blurJuz} value={juzValues[0] ?? ""} onChange={(event) => changeJuz(event.target.value ? [Number(event.target.value)] : [])} aria-required="true" aria-invalid={Boolean(juzError)} aria-describedby={juzError ? "juz-error" : undefined} className={inputStyle}>
            <option value="">Pilih satu Juz</option>{Array.from({ length: 30 }, (_, index) => index + 1).map((juz) => <option key={juz} value={juz}>Juz {juz}</option>)}
          </select></div>}
        <FieldError id="juz-error" message={juzError} />
        <p className="mt-3 text-xs leading-6 text-slate-500" aria-live="polite">{juzNotice || `${juzValues.length} Juz dipilih${juzValues.length ? `: ${juzValues.join(", ")}` : ""}.`}</p>
      </section>
      <section className={sectionStyle} aria-labelledby="scores-title">
        <div className="flex items-center gap-3"><span aria-hidden="true" className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-50 text-xs font-bold text-emerald-800">03</span><h2 id="scores-title" className="text-lg font-semibold text-slate-900">Penilaian Tasmi’</h2></div>
        <p id="scores-help" className="mt-3 text-sm leading-7 text-slate-500">Isi empat nilai dengan bilangan bulat 86–95. Predikat terisi otomatis.</p>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">{SCORE_FIELDS.map(({ key, label }) => <ScoreInput key={key} control={control} name={key} label={label} message={errors[key]?.message} />)}</div>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-xl bg-emerald-950 p-5 text-white" aria-live="polite">
          <div><p className="text-xs font-medium text-emerald-100/70">Rata-rata nilai</p><p className="mt-1 text-2xl font-bold tabular-nums">{average === null ? "—" : average.toLocaleString("id-ID", { maximumFractionDigits: 2 })}</p></div>
          <div className="text-sm font-semibold">{averageLabel ?? "Lengkapi empat nilai yang valid"}</div>
        </div>
        <p className="mt-3 text-xs leading-6 text-slate-500">86–89: Jayyid · 90–92: Jayyid Jiddan · 93–95: Mumtaz. Predikat rata-rata memakai nilai asli sebelum pembulatan.</p>
      </section>
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <p className="max-w-lg text-xs leading-6 text-slate-500">Periksa nama, kelas, Juz, dan nilai. Data akan disimpan atas nama akun Anda dengan status Menunggu verifikasi.</p>
        <button type="submit" disabled={!ready || busy || !slotsReady || !timeValidation.success} className="rounded-xl bg-emerald-800 px-6 py-3.5 text-sm font-semibold text-white hover:bg-emerald-900 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-800 disabled:cursor-wait disabled:opacity-60">{!ready ? "Menyiapkan formulir…" : busy ? "Mengirim data…" : "Kirim data Tasmi’"}</button>
      </div>
    </fieldset>
  </form>;
}
