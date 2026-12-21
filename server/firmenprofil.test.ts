import assert from "node:assert/strict";
import { firmenProfilAnwenden } from "./firmenprofil";

const basis = {
  firmenname: "Schneggenburger GmbH",
  uid_nummer: "CHE-111.111.111 MWST",
  bank_iban: "CH00 0000 0000 0000 0000 0",
  bank_name: "Bank 1",
  adresse: "Weg 1",
  firma2_firmenname: "Schneggenburger Montage GmbH",
  firma2_uid_nummer: "CHE-222.222.222 MWST",
  firma2_bank_iban: "CH11 1111 1111 1111 1111 1",
  firma2_bank_name: "",
};

// Firma 1 (und alles andere als 2): unveraendert
for (const nr of [undefined, null, 1, "1", 0, "x"]) {
  const r = firmenProfilAnwenden(basis, nr);
  assert.equal(r.fehler, undefined);
  assert.equal(r.sMap, basis);
}

// Firma 2: Name, UID, IBAN, Bank aus firma2_*, Adresse bleibt gleich
const z = firmenProfilAnwenden(basis, 2);
assert.equal(z.fehler, undefined);
assert.equal(z.sMap.firmenname, "Schneggenburger Montage GmbH");
assert.equal(z.sMap.uid_nummer, "CHE-222.222.222 MWST");
assert.equal(z.sMap.bank_iban, "CH11 1111 1111 1111 1111 1");
assert.equal(z.sMap.bank_name, "", "Bankname von Firma 1 darf nicht durchrutschen");
assert.equal(z.sMap.adresse, "Weg 1");
assert.equal(basis.firmenname, "Schneggenburger GmbH", "Original bleibt unveraendert");

// Firma 2 unvollstaendig: Fehler, nie Daten von Firma 1 verwenden
for (const fehlend of ["firma2_firmenname", "firma2_uid_nummer", "firma2_bank_iban"]) {
  const r = firmenProfilAnwenden({ ...basis, [fehlend]: "  " }, 2);
  assert.ok(r.fehler, `${fehlend} fehlt -> Fehler`);
}
assert.ok(firmenProfilAnwenden({ firmenname: "A", uid_nummer: "x", bank_iban: "y" }, "2").fehler);

console.log("Firmenprofil-Tests bestanden");
