import assert from "node:assert/strict";
import test from "node:test";
import { matchPageText, ocrVerdict } from "../src/ocr-match.ts";

const data = {
    "nom de naissance": "MARTIN",
    prénoms: "Maëlis-Gaëlle Marie",
    sexe: "F", // one letter: not checked
    nationalité: "FRA", // short: checked as a whole word
    "code postal": "75001",
    "date de naissance": "1990-07-13",
    "Liste des prénoms": ["DAVID"],
    "N° Dossier": "170231164713",
    "Nombre de pages du document": "0001", // short number: not checked
    "motif d'utilisation": "", // empty: not a field
};

test("fields printed on the page are found, despite OCR errors and layout", () => {
    const page = `JUSTIFICATIF D'IDENTITE
        Nom : MART1N   Prénoms : MAELIS GAELLE
        MARIE  David   Nationalité FRA
        12 rue de la Paix 75001 PARIS
        Né(e) le 13/07/1990
        Dossier n° 170 231 164 713`;
    const match = matchPageText(data, page);
    assert.deepEqual(match, {
        found: [
            "nom de naissance",
            "prénoms",
            "nationalité",
            "code postal",
            "date de naissance",
            "Liste des prénoms",
            "N° Dossier",
        ],
        missing: [],
        unchecked: ["sexe", "Nombre de pages du document"],
    });
    assert.equal(ocrVerdict(match), "intact");
});

test("a 2D-Doc pasted on another person's document is flagged", () => {
    const page =
        "Nom : DUPONT Prénoms : JEAN PAUL FRANCAISE 69001 Né le 13/07/1990 Dossier 170231164713";
    const match = matchPageText(data, page);
    assert.deepEqual(match.missing, [
        "nom de naissance",
        "prénoms",
        "nationalité", // "FRA" inside "FRANCAISE" is not the word FRA
        "code postal",
        "Liste des prénoms",
    ]);
    assert.equal(ocrVerdict(match), "mismatch");
});

test("verdict: unprinted secondary fields do not count, key fields do", () => {
    const m = (found, missing) => ({ found, missing, unchecked: [] });
    const keys = ["Nom", "Adresse ligne 4", "Code postal", "Ville"];
    assert.equal(ocrVerdict(m(["Nom"], [])), "unverifiable");
    // The case seen on a real document: the id is not printed.
    assert.equal(
        ocrVerdict(m(keys, ["Identifiant unique du document"])),
        "intact",
    );
    assert.equal(ocrVerdict(m(keys.slice(0, 3), ["Ville"])), "partial");
    assert.equal(ocrVerdict(m(keys.slice(1), ["Nom"])), "mismatch");
    assert.equal(
        ocrVerdict(m(keys.slice(0, 2), ["Code postal", "Ville"])),
        "mismatch",
    );
    // "Nombre de pages" is not a name.
    assert.equal(ocrVerdict(m(keys, ["Nombre de pages du document"])), "intact");
    // No key field at all: every field counts.
    assert.equal(ocrVerdict(m(["Type", "Pays"], ["Catégorie"])), "partial");
});

test("long values (images) are skipped and stay fast", () => {
    const photo = "A".repeat(20000);
    const page = "Nom : MARTIN ".repeat(300);
    const start = Date.now();
    const match = matchPageText({ nom: "MARTIN", photo }, page);
    assert.deepEqual(match, {
        found: ["nom"],
        missing: [],
        unchecked: ["photo"],
    });
    assert.ok(Date.now() - start < 100);
});

test("amounts printed with thousands separators are found", () => {
    const data = { "Revenu fiscal de référence": "11111", "Code postal": "75001" };
    const match = matchPageText(
        data,
        "Revenu fiscal de référence : 11 111 € 75001 PARIS",
    );
    assert.deepEqual(match.found, ["Revenu fiscal de référence", "Code postal"]);
    assert.deepEqual(
        matchPageText(data, "Revenu fiscal 11 112 € 75001").missing,
        ["Revenu fiscal de référence"],
    );
});

test("short numbers are found when printed with decimals", () => {
    const data = { "Nombre de parts": "3", "Nom": "MARTIN" };
    assert.deepEqual(
        matchPageText(data, "Nom MARTIN Nombre de parts : 3,00").found,
        ["Nombre de parts", "Nom"],
    );
    // Printed without decimals: still too short to tell, not checked.
    assert.deepEqual(
        matchPageText(data, "Nom MARTIN Nombre de parts : 3").unchecked,
        ["Nombre de parts"],
    );
    // Another value with decimals does not match.
    assert.deepEqual(
        matchPageText(data, "Nom MARTIN Nombre de parts : 2,50").unchecked,
        ["Nombre de parts"],
    );
    assert.deepEqual(
        matchPageText({ Montant: "11111" }, "Total 11 111,00 €").found,
        ["Montant"],
    );
});
