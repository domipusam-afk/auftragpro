// Farben pro Mitarbeiter im Kalender. Eigene Farbe (Mitarbeiterakte) hat Vorrang,
// sonst wird automatisch eine Standardfarbe nach Reihenfolge vergeben.
export const FARB_PALETTE = [
  "#16a34a", // gruen
  "#2563eb", // blau
  "#e8620a", // orange
  "#9333ea", // violett
  "#db2777", // pink
  "#0891b2", // tuerkis
  "#ca8a04", // senfgelb
  "#475569", // schiefergrau
] as const;

export function istHexFarbe(v: unknown): v is string {
  return typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v);
}

type MitarbeiterFarbe = { id: string; kalender_farbe?: string | null };

export function mitarbeiterFarbe(liste: MitarbeiterFarbe[], id: string): string | null {
  const idx = liste.findIndex((m) => m.id === id);
  if (idx < 0) return null;
  const eigene = liste[idx].kalender_farbe;
  if (istHexFarbe(eigene)) return eigene;
  return FARB_PALETTE[idx % FARB_PALETTE.length];
}

// Weisse oder dunkle Schrift, je nachdem was auf der Farbe lesbar ist
export function textFarbeFuer(hex: string): string {
  if (!istHexFarbe(hex)) return "#ffffff";
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const luminanz = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminanz > 0.62 ? "#111827" : "#ffffff";
}
