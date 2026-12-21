/**
 * Beleg (Foto oder PDF) fuer den Upload vorbereiten.
 * Fotos werden verkleinert (max. 1600 Pixel, JPEG), damit Handy-Fotos klein bleiben.
 * PDFs werden unveraendert uebernommen (max. 4 MB).
 */
export interface BelegDaten { name: string; mime: string; daten: string }

const MAX_PDF_BYTES = 4 * 1024 * 1024;
const MAX_KANTE = 1600;

function alsBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ""));
    reader.onerror = () => reject(new Error("Die Datei konnte nicht gelesen werden."));
    reader.readAsDataURL(blob);
  });
}

function bildLaden(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Das Foto konnte nicht gelesen werden.")); };
    img.src = url;
  });
}

export async function belegVorbereiten(file: File): Promise<BelegDaten> {
  if (file.type === "application/pdf") {
    if (file.size > MAX_PDF_BYTES) throw new Error("Das PDF ist zu gross (maximal 4 MB).");
    return { name: file.name, mime: "application/pdf", daten: await alsBase64(file) };
  }
  if (!file.type.startsWith("image/")) throw new Error("Bitte ein Foto oder ein PDF wählen.");
  const img = await bildLaden(file);
  const faktor = Math.min(1, MAX_KANTE / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.width * faktor));
  canvas.height = Math.max(1, Math.round(img.height * faktor));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Das Foto konnte nicht verarbeitet werden.");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob: Blob | null = await new Promise((res) => canvas.toBlob(res, "image/jpeg", 0.78));
  if (!blob) throw new Error("Das Foto konnte nicht verarbeitet werden.");
  const basis = file.name.replace(/\.[^.]+$/, "") || "Beleg";
  return { name: `${basis}.jpg`, mime: "image/jpeg", daten: await alsBase64(blob) };
}

/** Beleg in neuem Tab oeffnen. Das Fenster wird sofort geoeffnet, damit der Popup-Blocker nicht greift. */
export function belegOeffnen(fenster: Window | null, beleg: { mime: string; daten: string }) {
  const bytes = Uint8Array.from(atob(beleg.daten), (c) => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: beleg.mime }));
  if (fenster) fenster.location.href = url;
  else window.open(url, "_blank");
}
