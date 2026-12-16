/* Native img elements are intentional: the same decoded images are captured at 300 dpi. */
/* eslint-disable @next/next/no-img-element */
import type { CSSProperties, Ref } from "react";
import type { PaperSize } from "@/types/database";
import type { CertificateModel } from "@/lib/certificates/model";
import { PAPER_SIZES } from "@/lib/certificates/presentation";
import styles from "./sheet.module.css";

function frameSource(color: string) {
  // color is validated by certificateColor; the frame remains vector until canvas export.
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="794" height="1123" viewBox="0 0 794 1123"><g fill="none" stroke="${color}" stroke-width="10"><path d="M8 274V8H786V274M8 846V1115H786V846"/><path d="M34 449V34H760V449M34 670V1088H760V670"/></g><g fill="${color}" stroke="#f1c84c" stroke-width="7"><path d="M40 40H185L72 148L40 118Z"/><path d="M754 40H609L722 148L754 118Z"/><path d="M40 134L94 188L40 242"/><path d="M754 134L700 188L754 242"/></g><path d="M40 167L75 201L40 235M754 167L719 201L754 235" fill="none" stroke="#f1c84c" stroke-width="7"/><path d="M60 1115C235 1060 322 1043 473 1062C610 1079 693 1045 780 993V1115Z" fill="#ffcc4d"/><path d="M69 1115C238 1069 326 1051 471 1072C611 1090 695 1058 780 1034V1115Z" fill="${color}"/><path d="M335 1094C504 1110 653 1107 780 1071" fill="none" stroke="#ffcc4d" stroke-width="7"/></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function CertificateSheet({ model, paper, logoUrl, sheetRef }: {
  model: CertificateModel; paper: PaperSize; logoUrl: string | null; sheetRef?: Ref<HTMLDivElement>;
}) {
  const size = PAPER_SIZES[paper];
  const style = { "--certificate-color": model.color, width: `${size.widthMm}mm`, height: `${size.heightMm}mm` } as CSSProperties;
  const shortHijriDate = model.dates.hijri.replace(/^0/, "").replace(/ Hijriyah$/, " H");
  const signatureSchoolName = model.schoolName.replace(/^SDIT\s+Fitrah\s+Insani\s+Langkapura$/i, "SDIT Fitrah Insani Langkapura");
  return <div ref={sheetRef} className={styles.sheet} style={style} data-certificate-sheet data-paper={paper} aria-label={`Sertifikat Tasmi’ ${model.studentName}`}>
    <img alt="" className={styles.frame} src={frameSource(model.color)} draggable={false} />
    <div className={styles.watermark} aria-hidden="true">
      <img alt="" src={logoUrl ?? "/certificate/school-watermark.png"} crossOrigin={logoUrl ? "anonymous" : undefined} />
    </div>
    <header className={`${styles.masthead} ${logoUrl ? "" : styles.defaultMasthead}`}>
      {logoUrl ? <>
        <img className={styles.customLogo} src={logoUrl} crossOrigin="anonymous" alt={`Logo ${model.schoolName}`} />
        <p className={styles.school} data-fit-text>{model.schoolName}</p>
        {model.tagline && <p className={styles.tagline} data-fit-text>{model.tagline}</p>}
      </> : <img className={styles.defaultLogo} alt="Logo JSIT, Yayasan Fitrah Insani, dan SDIT Fitrah Insani Langkapura beserta nama sekolah dan slogan" src="/certificate/logo-fix.png" />}
    </header>
    <img className={styles.bismillah} src="/certificate/bismillah-reference.svg" alt="بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ" lang="ar" dir="rtl" />
    <div className={styles.title}><p>Sertifikat</p><h2>Tasmi’</h2></div>
    <p className={styles.number} data-fit-text>Nomor : {model.number}</p>
    <p className={styles.given}>Diberikan kepada:</p>
    <div className={styles.name}><p data-fit-text data-fit-mode="name">{model.studentName}</p></div>
    <p className={styles.achievement} data-fit-text data-fit-mode="box">{model.achievement}</p>
    <table className={styles.scores}>
      <caption className={styles.screenReader}>Capaian nilai Tasmi’ {model.studentName}</caption>
      <thead><tr><th>Aspek Penilaian</th><th>Nilai</th><th>Keterangan</th></tr></thead>
      <tbody>{model.scores.map((score) => <tr key={score.label}><th scope="row">{score.label}</th><td>{score.value}</td><td>{score.predicate}</td></tr>)}</tbody>
    </table>
    <p className={styles.prayer} data-fit-text>Semoga menjadi ahlul Qur’an yang istiqamah dan berguna bagi agama, nusa dan bangsa.</p>
    <footer className={styles.signatures}>
      <section className={styles.headmaster}>
        <div className={styles.signatureRole}>
          <p>Mengetahui,</p>
          <p data-fit-text>Kepala {signatureSchoolName}</p>
        </div>
        <p className={styles.signer} data-fit-text><span>{model.headmaster}</span></p>
        <p data-fit-text>NIK {model.headmasterNik}</p>
      </section>
      <section className={styles.coordinator}>
        <div className={styles.dates}>
          <p data-fit-text><span className={styles.dateRule}>{model.city}, {model.dates.gregorian}</span></p>
          <p data-fit-text>{shortHijriDate}</p>
        </div>
        <div className={styles.signatureRole}>
          <p>Koordinator Al-Qur’an</p>
        </div>
        <p className={styles.signer} data-fit-text><span>{model.coordinator}</span></p>
        <p data-fit-text>NIK {model.coordinatorNik}</p>
      </section>
    </footer>
  </div>;
}
