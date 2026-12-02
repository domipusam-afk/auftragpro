// Gemeinsame Soll-Stunden-Rechnung (Server und Oberfläche rechnen identisch).

// Ostersonntag (Gauss-Algorithmus, gregorianischer Kalender)
export function ostersonntag(jahr: number): Date {
  const a = jahr % 19;
  const b = Math.floor(jahr / 100);
  const c = jahr % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const monat = Math.floor((h + l - 7 * m + 114) / 31);
  const tag = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(jahr, monat - 1, tag);
}

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const plusTage = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

// Öffentliche Ruhetage Kanton Thurgau nach Ruhetagsgesetz (RB 822.9, § 1):
// Neujahr, 2. Januar, Karfreitag, Ostermontag, 1. Mai, Auffahrt, Pfingstmontag,
// 1. August, Weihnachtstag, 26. Dezember.
export function feiertageThurgau(jahr: number): Array<{ datum: string; name: string }> {
  const ostern = ostersonntag(jahr);
  return [
    { datum: `${jahr}-01-01`, name: "Neujahr" },
    { datum: `${jahr}-01-02`, name: "Berchtoldstag" },
    { datum: iso(plusTage(ostern, -2)), name: "Karfreitag" },
    { datum: iso(plusTage(ostern, 1)), name: "Ostermontag" },
    { datum: `${jahr}-05-01`, name: "Tag der Arbeit" },
    { datum: iso(plusTage(ostern, 39)), name: "Auffahrt" },
    { datum: iso(plusTage(ostern, 50)), name: "Pfingstmontag" },
    { datum: `${jahr}-08-01`, name: "Bundesfeiertag" },
    { datum: `${jahr}-12-25`, name: "Weihnachtstag" },
    { datum: `${jahr}-12-26`, name: "Stephanstag" },
  ].sort((x, y) => x.datum.localeCompare(y.datum));
}

// Text aus den Einstellungen (ein Datum pro Zeile, optional mit Name danach) -> Liste von Daten
export function parseFeiertage(text: string | null | undefined): string[] {
  const out = new Set<string>();
  for (const line of String(text || "").split(/\r?\n/)) {
    const m = line.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) out.add(`${m[1]}-${m[2]}-${m[3]}`);
  }
  return Array.from(out);
}

// Arbeitstage (Mo-Fr) eines Monats (monat 1-12). Feiertage auf Mo-Fr zählen nicht mit.
export function arbeitstageImMonat(jahr: number, monat: number, feiertage: string[] = []): { arbeitstage: number; feiertageAmWerktag: number } {
  const tage = new Date(jahr, monat, 0).getDate();
  const fSet = new Set(feiertage);
  let arbeitstage = 0;
  let feiertageAmWerktag = 0;
  for (let d = 1; d <= tage; d++) {
    const wd = new Date(jahr, monat - 1, d).getDay();
    if (wd === 0 || wd === 6) continue;
    const key = `${jahr}-${String(monat).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    if (fSet.has(key)) feiertageAmWerktag++;
    else arbeitstage++;
  }
  return { arbeitstage, feiertageAmWerktag };
}

// Soll-Stunden: Arbeitstage / 5 * Wochenstunden * Pensum
export function sollStundenMonat(jahr: number, monat: number, wochenstunden: number, pensumProzent: number, feiertage: string[] = []): number {
  const { arbeitstage } = arbeitstageImMonat(jahr, monat, feiertage);
  return Math.round((arbeitstage / 5) * wochenstunden * (pensumProzent / 100) * 10) / 10;
}

// ─── Leistungsarten (Zeiterfassung) ───────────────────────────────────────────
export const LEISTUNGSARTEN = [
  { code: "100", label: "Arbeit", zaehltAlsArbeit: true },
  { code: "105", label: "Auswärtiger Arbeitstag", zaehltAlsArbeit: true },
  { code: "110", label: "Weiterbildung (bezahlte Arbeitszeit)", zaehltAlsArbeit: true },
  { code: "115", label: "Homeoffice", zaehltAlsArbeit: true },
  { code: "120", label: "Berufsschule / Kurs", zaehltAlsArbeit: true },
  { code: "210", label: "Umzug", zaehltAlsArbeit: true },
  { code: "400", label: "Kompensation", zaehltAlsArbeit: false },
] as const;

export const LEISTUNGSART_CODES: string[] = LEISTUNGSARTEN.map((l) => l.code);

// Unbekannte oder leere Werte gelten als "100 Arbeit"
export function normalisiereLeistungsart(v: unknown): string {
  const s = String(v ?? "").trim();
  return LEISTUNGSART_CODES.includes(s) ? s : "100";
}

export function leistungsartLabel(code: unknown): string {
  const c = normalisiereLeistungsart(code);
  const l = LEISTUNGSARTEN.find((x) => x.code === c)!;
  return `${l.code} ${l.label}`;
}

export const zaehltAlsArbeit = (code: unknown): boolean =>
  LEISTUNGSARTEN.find((l) => l.code === normalisiereLeistungsart(code))!.zaehltAlsArbeit;

// Minuten aufteilen: gearbeitet (zählt als Arbeit) und Kompensation (Zeitausgleich bezogen)
export function summiereMinuten(rows: Array<{ dauer_minuten?: number | null; leistungsart?: string | null }>) {
  let arbeit = 0;
  let kompensation = 0;
  for (const r of rows) {
    const m = Number(r.dauer_minuten) || 0;
    if (zaehltAlsArbeit(r.leistungsart)) arbeit += m;
    else kompensation += m;
  }
  return { arbeitMin: arbeit, kompensationMin: kompensation };
}

// ─── Abwesenheiten (Ferien, Frei, Krank, Militär) ─────────────────────────────
export const ABWESENHEIT_ARTEN = [
  { art: "ferien", label: "Ferien" },
  { art: "frei", label: "Frei" },
  { art: "krank", label: "Krank" },
  { art: "militaer", label: "Militär / Zivilschutz" },
] as const;

export const abwesenheitLabel = (art: string): string =>
  ABWESENHEIT_ARTEN.find((a) => a.art === art)?.label ?? art;

export type AbwesenheitZeitraum = { von: string; bis: string; art?: string };

// Alle Tage (Mo-Fr, ohne Feiertage) eines Monats, die durch Abwesenheiten abgedeckt sind
export function abwesenheitsTageImMonat(
  jahr: number,
  monat: number,
  abwesenheiten: AbwesenheitZeitraum[],
  feiertage: string[] = [],
): { total: number; proArt: Record<string, number> } {
  const tage = new Date(jahr, monat, 0).getDate();
  const fSet = new Set(feiertage);
  const proArt: Record<string, number> = {};
  let total = 0;
  for (let d = 1; d <= tage; d++) {
    const wd = new Date(jahr, monat - 1, d).getDay();
    if (wd === 0 || wd === 6) continue;
    const key = `${jahr}-${String(monat).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    if (fSet.has(key)) continue;
    const treffer = abwesenheiten.find((a) => a.von <= key && key <= a.bis);
    if (treffer) {
      total++;
      const art = treffer.art || "ferien";
      proArt[art] = (proArt[art] || 0) + 1;
    }
  }
  return { total, proArt };
}

// Soll-Stunden inkl. Feiertage und Abwesenheiten
export function sollStundenMitAbwesenheit(
  jahr: number,
  monat: number,
  wochenstunden: number,
  pensumProzent: number,
  feiertage: string[],
  abwesenheiten: AbwesenheitZeitraum[],
): { soll: number; abwesenheitsTage: number; proArt: Record<string, number> } {
  const { arbeitstage } = arbeitstageImMonat(jahr, monat, feiertage);
  const abw = abwesenheitsTageImMonat(jahr, monat, abwesenheiten, feiertage);
  const netto = Math.max(0, arbeitstage - abw.total);
  const soll = Math.round((netto / 5) * wochenstunden * (pensumProzent / 100) * 10) / 10;
  return { soll, abwesenheitsTage: abw.total, proArt: abw.proArt };
}

// ─── 13. Monatslohn ──────────────────────────────────────────────────────────
// Wird einmal im Jahr im Auszahlungsmonat (Standard: November) bezahlt.
// Anteilig nach Monaten: Eintritt im laufenden Jahr -> nur die Monate ab Eintritt bis Jahresende.
// Eintritt am 1. eines Monats zählt diesen Monat voll; sonst wird der Eintrittsmonat nach Kalendertagen anteilig gezählt.
// Ohne gültiges Eintrittsdatum oder bei Eintritt vor dem Jahr: 12 von 12 Monaten.
export function dreizehnterMonate(jahr: number, eintritt: string | null | undefined): number {
  const m = String(eintritt || "").trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return 12;
  const ej = Number(m[1]), em = Number(m[2]), ed = Number(m[3]);
  if (!(em >= 1 && em <= 12 && ed >= 1 && ed <= 31)) return 12;
  if (ej < jahr) return 12;
  if (ej > jahr) return 0;
  const tageImMonat = new Date(jahr, em, 0).getDate();
  const eintrittsMonatAnteil = (tageImMonat - ed + 1) / tageImMonat;
  const monate = (12 - em) + Math.min(1, Math.max(0, eintrittsMonatAnteil));
  return Math.round(monate * 100) / 100;
}

// Betrag des 13. Monatslohns für ein Jahr
export function dreizehnterBetrag(monatslohn: number, jahr: number, eintritt: string | null | undefined): { monate: number; betrag: number } {
  const monate = dreizehnterMonate(jahr, eintritt);
  return { monate, betrag: Math.round(((Number(monatslohn) || 0) * monate / 12) * 100) / 100 };
}

// ─── Ferienguthaben ──────────────────────────────────────────────────────────
// Anspruch pro Jahr (Standard aus den Einstellungen, pro Mitarbeiter überschreibbar),
// im Eintrittsjahr anteilig nach Monaten (gleiche Rechnung wie beim 13. Monatslohn).
export function ferienAnspruchJahr(anspruchTage: number, jahr: number, eintritt: string | null | undefined): { monate: number; tage: number } {
  const monate = dreizehnterMonate(jahr, eintritt);
  return { monate, tage: Math.round(((Number(anspruchTage) || 0) * monate / 12) * 10) / 10 };
}

// Bezogene Ferientage im Jahr: Mo-Fr, ohne Feiertage; zählt die Arten "ferien" und "frei"
export function bezogeneFerienTage(jahr: number, abwesenheiten: AbwesenheitZeitraum[], feiertage: string[] = []): number {
  let summe = 0;
  const relevant = abwesenheiten.filter((a) => (a.art || "ferien") === "ferien" || a.art === "frei");
  for (let m = 1; m <= 12; m++) summe += abwesenheitsTageImMonat(jahr, m, relevant, feiertage).total;
  return summe;
}

export function ferienGuthaben(
  anspruchTage: number,
  jahr: number,
  eintritt: string | null | undefined,
  abwesenheiten: AbwesenheitZeitraum[],
  feiertage: string[] = [],
): { anspruch: number; bezogen: number; rest: number; monate: number } {
  const a = ferienAnspruchJahr(anspruchTage, jahr, eintritt);
  const bezogen = bezogeneFerienTage(jahr, abwesenheiten, feiertage);
  return { anspruch: a.tage, bezogen, rest: Math.round((a.tage - bezogen) * 10) / 10, monate: a.monate };
}

// ─── Lohnabzüge (Arbeitnehmeranteil) ─────────────────────────────────────────
// Gesetzliche Standardsätze 2026 (BSV): AHV 4,35 %, IV 0,7 %, EO 0,25 %, ALV 1,1 %.
// Die Liste ist in den Einstellungen änderbar (Schlüssel "lohnabzuege", eine Zeile pro Abzug: "Name; Prozent").
export type LohnAbzugDef = { key: string; label: string; rate: number; fix?: number };

export const STANDARD_LOHNABZUEGE_TEXT = "AHV; 4,35\nIV; 0,7\nEO; 0,25\nALV; 1,1";

// Text "Name; Prozent" oder "Name; 164,45 CHF" (fester Monatsbetrag) pro Zeile -> Liste. Ungültige Zeilen werden ignoriert.
export function parseLohnabzuege(text: string | null | undefined): LohnAbzugDef[] {
  const out: LohnAbzugDef[] = [];
  const keys = new Set<string>();
  for (const line of String(text || "").split(/\r?\n/)) {
    const t = line.trim();
    if (!t) continue;
    const i = t.lastIndexOf(";");
    if (i < 1) continue;
    const label = t.slice(0, i).trim();
    const rest = t.slice(i + 1).trim();
    const istFix = /chf|fr\.?|sfr/i.test(rest);
    const zahl = parseFloat(rest.replace(/chf|fr\.?|sfr|%/gi, "").replace(/['\s]/g, "").replace(",", "."));
    if (!label || !Number.isFinite(zahl) || zahl <= 0) continue;
    if (!istFix && zahl > 50) continue;
    if (istFix && zahl > 100000) continue;
    let key = label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || "abzug";
    while (keys.has(key)) key += "_";
    keys.add(key);
    if (istFix) out.push({ key, label, rate: 0, fix: Math.round(zahl * 100) / 100 });
    else out.push({ key, label, rate: Math.round(zahl * 100000) / 10000000 });
  }
  return out;
}

// Gespeicherte Einstellung; nur wenn die Einstellung nie gesetzt wurde (null/undefined), gelten die Standardsätze.
// Eine bewusst geleerte Liste bedeutet: keine Abzüge.
export function lohnabzuegeAusEinstellung(text: string | null | undefined): LohnAbzugDef[] {
  return parseLohnabzuege(text == null ? STANDARD_LOHNABZUEGE_TEXT : text);
}
