import { useState } from "react";
import { Trash2, ChevronRight, ChevronLeft } from "lucide-react";

// Zeiteinträge übersichtlich anzeigen:
// - modus "tage": eine Zeile pro Tag und Mitarbeiter (Zeitblöcke als Felder, Total rechts), Tipp öffnet die Einzelblöcke.
// - modus "monate": zusätzlich nach Monat gruppiert, jede Woche ist ein Aufklapp-Bereich (neueste Woche offen).

export interface ZeitZeile {
  id: string;
  auftrag_id?: string | null;
  mitarbeiter?: string | null;
  beschreibung?: string | null;
  datum: string;
  start_zeit?: string | null;
  end_zeit?: string | null;
  dauer_minuten?: number | null;
  ort?: string | null;
  maschinenpark?: string | null;
}

const WOCHENTAGE = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
const MONATE = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];

function teile(iso: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || "");
  return m ? { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) } : null;
}

// "Mo 21.12.2026" (lang) bzw. "Mo 21.12." (kurz)
export function datumMitWochentag(iso: string, kurz = false): string {
  const t = teile(iso);
  if (!t) return iso || "";
  const wt = WOCHENTAGE[new Date(Date.UTC(t.y, t.m - 1, t.d)).getUTCDay()];
  const dd = String(t.d).padStart(2, "0");
  const mm = String(t.m).padStart(2, "0");
  return kurz ? `${wt} ${dd}.${mm}.` : `${wt} ${dd}.${mm}.${t.y}`;
}

// ISO-Kalenderwoche (Jahr + Woche) und Montag der Woche
export function isoWoche(iso: string): { key: string; kw: number; montag: number } {
  const t = teile(iso)!;
  const tag = Date.UTC(t.y, t.m - 1, t.d);
  const wd = (new Date(tag).getUTCDay() + 6) % 7; // Mo=0
  const montag = tag - wd * 86400000;
  const donnerstag = new Date(montag + 3 * 86400000);
  const jahr = donnerstag.getUTCFullYear();
  const jan1 = Date.UTC(jahr, 0, 1);
  const kw = Math.floor((donnerstag.getTime() - jan1) / 86400000 / 7) + 1;
  return { key: `${jahr}-${String(kw).padStart(2, "0")}`, kw, montag };
}

function dauerText(min: number): string {
  if (!min) return "0min";
  const h = Math.floor(min / 60);
  const r = min % 60;
  return h > 0 ? `${h}h ${r}min` : `${r}min`;
}

export function gruppiereNachTag<T extends ZeitZeile>(eintraege: T[]) {
  const map = new Map<string, { key: string; datum: string; mitarbeiter: string; zeilen: T[]; minuten: number }>();
  for (const e of eintraege) {
    const ma = e.mitarbeiter || "—";
    const key = `${e.datum}|${ma}`;
    let g = map.get(key);
    if (!g) {
      g = { key, datum: e.datum, mitarbeiter: ma, zeilen: [], minuten: 0 };
      map.set(key, g);
    }
    g.zeilen.push(e);
    g.minuten += e.dauer_minuten || 0;
  }
  const liste = Array.from(map.values());
  liste.forEach((g) => g.zeilen.sort((a, b) => (a.start_zeit || "").localeCompare(b.start_zeit || "")));
  liste.sort((a, b) => b.datum.localeCompare(a.datum) || a.mitarbeiter.localeCompare(b.mitarbeiter));
  return liste;
}

type Tag<T extends ZeitZeile> = ReturnType<typeof gruppiereNachTag<T>>[number];

// Monat -> Woche -> Tage
export function gruppiereNachMonatUndWoche<T extends ZeitZeile>(eintraege: T[]) {
  const tage = gruppiereNachTag(eintraege);
  const monate = new Map<string, { key: string; label: string; minuten: number; wochen: Map<string, { key: string; kw: number; label: string; minuten: number; tage: Tag<T>[] }> }>();
  for (const tag of tage) {
    const t = teile(tag.datum);
    if (!t) continue;
    const mKey = `${t.y}-${String(t.m).padStart(2, "0")}`;
    let mo = monate.get(mKey);
    if (!mo) {
      mo = { key: mKey, label: `${MONATE[t.m - 1]} ${t.y}`, minuten: 0, wochen: new Map() };
      monate.set(mKey, mo);
    }
    const w = isoWoche(tag.datum);
    let wo = mo.wochen.get(w.key);
    if (!wo) {
      // Wochenbereich auf den Monat zuschneiden, z.B. "28.–31.12."
      const monatsErster = Date.UTC(t.y, t.m - 1, 1);
      const monatsLetzter = Date.UTC(t.y, t.m, 0);
      const von = new Date(Math.max(w.montag, monatsErster));
      const bis = new Date(Math.min(w.montag + 6 * 86400000, monatsLetzter));
      const mm = String(t.m).padStart(2, "0");
      const label = von.getUTCDate() === bis.getUTCDate()
        ? `KW ${w.kw} · ${von.getUTCDate()}.${mm}.`
        : `KW ${w.kw} · ${von.getUTCDate()}.–${bis.getUTCDate()}.${mm}.`;
      wo = { key: w.key, kw: w.kw, label, minuten: 0, tage: [] };
      mo.wochen.set(w.key, wo);
    }
    wo.tage.push(tag);
    wo.minuten += tag.minuten;
    mo.minuten += tag.minuten;
  }
  return Array.from(monate.values())
    .sort((a, b) => b.key.localeCompare(a.key))
    .map((m) => ({
      ...m,
      wochen: Array.from(m.wochen.values()).sort((a, b) => b.tage[0].datum.localeCompare(a.tage[0].datum)),
    }));
}

function TagesZeile<T extends ZeitZeile>({
  tag, ortLabel, onDelete, auftragLabel, zeigeOrt,
}: {
  tag: Tag<T>;
  ortLabel: (ort?: string | null, maschine?: string | null) => string;
  onDelete?: (id: string) => void;
  auftragLabel?: (auftragId: string | null | undefined) => string;
  zeigeOrt: "immer" | "nur-wenn-verschieden";
}) {
  const [offen, setOffen] = useState(false);
  const orte = Array.from(new Set(tag.zeilen.map((z) => (z.ort ? ortLabel(z.ort, z.maschinenpark) : "")).filter(Boolean)));
  const auftraege = Array.from(new Set(tag.zeilen.map((z) => (auftragLabel ? auftragLabel(z.auftrag_id) : "")).filter(Boolean)));
  const zusatz = [
    zeigeOrt === "immer" || orte.length > 1 ? orte.join(", ") : "",
    auftraege.join(", "),
  ].filter(Boolean).join(" · ");
  const zeit = (e: T) => `${(e.start_zeit || "").slice(0, 5)}–${e.end_zeit ? e.end_zeit.slice(0, 5) : "läuft"}`;

  return (
    <div className="border-t first:border-t-0" data-testid="zeit-tag">
      <button
        type="button"
        onClick={() => setOffen((o) => !o)}
        className="w-full flex items-center gap-3 px-3 py-2 text-left hover:bg-muted/40"
        aria-expanded={offen}
      >
        <ChevronRight className={`h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform ${offen ? "rotate-90" : ""}`} />
        <div className="min-w-[70px] shrink-0">
          <div className="text-sm font-semibold">{datumMitWochentag(tag.datum, true)}</div>
          <div className="text-xs text-muted-foreground truncate">{tag.mitarbeiter}</div>
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap gap-1.5">
            {tag.zeilen.map((e) => (
              <span key={e.id} className="bg-muted rounded px-2 py-0.5 font-mono text-xs">{zeit(e)}</span>
            ))}
          </div>
          {zusatz && <div className="text-xs text-muted-foreground mt-1 truncate">{zusatz}</div>}
        </div>
        <span className="text-sm font-bold shrink-0" style={{ color: "hsl(var(--primary))" }}>{dauerText(tag.minuten)}</span>
      </button>
      {offen && (
        <div className="bg-muted/30 px-3 pb-2 pl-9 divide-y">
          {tag.zeilen.map((e) => (
            <div key={e.id} className="flex items-center justify-between gap-3 py-1.5">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-mono">{zeit(e)}</span>
                  {!!e.dauer_minuten && e.dauer_minuten > 0 && <span className="text-xs font-semibold text-muted-foreground">{dauerText(e.dauer_minuten)}</span>}
                  {e.ort && <span className="text-xs text-muted-foreground">{ortLabel(e.ort, e.maschinenpark)}</span>}
                </div>
                {e.beschreibung && e.beschreibung !== "Tagesarbeitszeit" && (
                  <p className="text-xs text-muted-foreground mt-0.5 truncate">{e.beschreibung}</p>
                )}
              </div>
              {onDelete && (
                <button type="button" onClick={() => onDelete(e.id)} className="text-muted-foreground hover:text-destructive shrink-0" title="Eintrag löschen">
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function MonatsAnsicht<T extends ZeitZeile>({
  eintraege, ortLabel, onDelete, auftragLabel,
}: {
  eintraege: T[];
  ortLabel: (ort?: string | null, maschine?: string | null) => string;
  onDelete?: (id: string) => void;
  auftragLabel?: (auftragId: string | null | undefined) => string;
}) {
  const monate = gruppiereNachMonatUndWoche(eintraege); // neuester Monat zuerst
  const [gewaehlt, setGewaehlt] = useState<string | null>(null);
  if (monate.length === 0) return null;
  let idx = monate.findIndex((m) => m.key === gewaehlt);
  if (idx < 0) idx = 0;
  const mo = monate[idx];
  const aelter = idx < monate.length - 1 ? monate[idx + 1] : null;
  const neuer = idx > 0 ? monate[idx - 1] : null;
  const knopf = "h-8 w-8 flex items-center justify-center rounded-md hover:bg-muted disabled:opacity-30 disabled:hover:bg-transparent";

  return (
    <div className="rounded-lg border bg-card overflow-hidden" data-testid="zeit-monate">
      <div className="flex items-center justify-between gap-3 px-3 py-3">
        <button type="button" className={knopf} disabled={!aelter} onClick={() => aelter && setGewaehlt(aelter.key)} aria-label="Vorheriger Monat">
          <ChevronLeft className="h-4 w-4" />
        </button>
        <div className="text-center">
          <div className="text-sm font-semibold">{mo.label}</div>
          <div className="text-xs font-semibold" style={{ color: "hsl(var(--primary))" }}>Total {dauerText(mo.minuten)}</div>
        </div>
        <button type="button" className={knopf} disabled={!neuer} onClick={() => neuer && setGewaehlt(neuer.key)} aria-label="Nächster Monat">
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
      {mo.wochen.map((wo, i) => (
        <details key={`${mo.key}-${wo.key}`} open={i === 0} className="group border-t">
          <summary className="flex items-center justify-between gap-3 px-3 py-2 cursor-pointer list-none [&::-webkit-details-marker]:hidden hover:bg-muted/40">
            <span className="flex items-center gap-2 text-sm">
              <ChevronRight className="h-3.5 w-3.5 text-muted-foreground transition-transform group-open:rotate-90" />
              {wo.label}
            </span>
            <span className="text-sm font-semibold">{dauerText(wo.minuten)}</span>
          </summary>
          <div className="border-t">
            {wo.tage.map((t) => (
              <TagesZeile key={t.key} tag={t} ortLabel={ortLabel} onDelete={onDelete} auftragLabel={auftragLabel} zeigeOrt="nur-wenn-verschieden" />
            ))}
          </div>
        </details>
      ))}
    </div>
  );
}

export default function ZeitTageListe<T extends ZeitZeile>({
  eintraege,
  ortLabel,
  onDelete,
  auftragLabel,
  maxTage,
  modus = "tage",
}: {
  eintraege: T[];
  ortLabel: (ort?: string | null, maschine?: string | null) => string;
  onDelete?: (id: string) => void;
  auftragLabel?: (auftragId: string | null | undefined) => string;
  maxTage?: number;
  modus?: "tage" | "monate";
}) {
  if (modus === "monate") {
    return <MonatsAnsicht eintraege={eintraege} ortLabel={ortLabel} onDelete={onDelete} auftragLabel={auftragLabel} />;
  }

  let tage = gruppiereNachTag(eintraege);
  if (maxTage) tage = tage.slice(0, maxTage);
  return (
    <div className="rounded-lg border bg-card overflow-hidden">
      {tage.map((t) => (
        <TagesZeile key={t.key} tag={t} ortLabel={ortLabel} onDelete={onDelete} auftragLabel={auftragLabel} zeigeOrt="immer" />
      ))}
    </div>
  );
}
