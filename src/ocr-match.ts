import type { DataValue } from "./types/vds";

// Which 2D-Doc fields appear in the text read on the scanned page: a copied 2D-Doc pasted on
// a doctored document carries a valid signature, but its fields no longer match the print.
// An indication only: OCR misreads and fields that are not printed lower it too.
export type OcrMatch = {
    found: string[];
    missing: string[];
    unchecked: string[];
};

// "intact": every key field checked is printed; "partial": one key field is missing (likely
// an OCR misread, check it by eye); "mismatch": the holder's name or several key fields are.
export type OcrVerdict = "intact" | "partial" | "mismatch" | "unverifiable";

const keyName = (key: string) =>
    key
        .normalize("NFD")
        .replace(/\p{M}/gu, "")
        .toLowerCase();

// The holder's name: a doctored document changes it first.
const HOLDER = /\bnoms?\b|prenom/;
// Key fields: what a forger changes (holder, address, dates of birth, numbers, amounts).
// The others (unique document ids, types, codes, page counts) are often not printed: a missing
// one does not lower the index.
// ponytail: matched on the API's field names; a per-document-type list if this misclassifies.
const KEY =
    /\bnoms?\b|prenom|adresse|code postal|ville|commune|naissance|numero|\bn\b|dossier|montant|revenu|fiscal|reference|titulaire|beneficiaire|declarant/;
export const isKeyField = (key: string) => KEY.test(keyName(key));

export function ocrVerdict({ found, missing }: OcrMatch): OcrVerdict {
    const checked = [...found, ...missing];
    if (checked.length < 2) return "unverifiable"; // one field proves little
    // A document without key fields: all of them count.
    const isKey = checked.some(isKeyField) ? isKeyField : () => true;
    const keyMissing = missing.filter(isKey);
    if (keyMissing.length === 0) return "intact";
    const holderMissing = keyMissing.some((k) => HOLDER.test(keyName(k)));
    return keyMissing.length === 1 && !holderMissing ? "partial" : "mismatch";
}

// Uppercase, no accents, letters and digits only: spacing, line breaks and punctuation
// (dates, amounts) differ between the print, the OCR and the 2D-Doc.
const clean = (s: string) =>
    s
        .normalize("NFD")
        .replace(/\p{M}/gu, "")
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "");

// Characters OCR confuses, folded to one on both sides.
const LOOKALIKES: Record<string, string> = {
    "0": "O",
    "1": "I",
    L: "I",
    "5": "S",
    "8": "B",
};
const fold = (s: string) => s.replace(/[015L8]/g, (c) => LOOKALIKES[c]);

// The forms a value may be printed in. ISO dates are printed DD/MM/YYYY on French documents.
function variants(value: string): string[] {
    const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
    if (iso) {
        const [, y, m, d] = iso;
        return [d + m + y, d + m + y.slice(2), y + m + d];
    }
    // A number ("3", "11111.5") is also looked up by value among the page's decimal numbers.
    const number = /^\d+(?:[.,]\d+)?$/.test(value)
        ? NUMBER + Number(value.replace(",", "."))
        : null;
    return number ? [clean(value), number] : [clean(value)];
}

function leaves(value: DataValue): string[] {
    if (value === null || value === undefined) return [];
    if (Array.isArray(value)) return value.flatMap(leaves);
    if (typeof value === "object") return Object.values(value).flatMap(leaves);
    return [String(value)];
}

// Approximate substring search (Sellers): edit distance of `needle` to the closest
// substring of `text`, stopping early once within `maxErrors`.
function withinDistance(text: string, needle: string, maxErrors: number) {
    if (text.includes(needle)) return true;
    if (maxErrors === 0) return false;
    let prev = Uint16Array.from({ length: needle.length + 1 }, (_, i) => i);
    let row = new Uint16Array(needle.length + 1); // reused: no allocation per character
    for (const ch of text) {
        for (let i = 1; i <= needle.length; i++) {
            const cost = needle[i - 1] === ch ? 0 : 1;
            row[i] = Math.min(prev[i - 1] + cost, prev[i] + 1, row[i - 1] + 1);
        }
        if (row[needle.length] <= maxErrors) return true;
        [prev, row] = [row, prev];
    }
    return false;
}

type Page = { text: string; words: Set<string>; decimals: Set<string> };

// Prefix of a numeric form; clean() strips it from every other form, so it never collides.
const NUMBER = "#";

// null: not checkable. One letter, or a number of 4 digits or less ("0001" pages, "30" days),
// matches by chance or is not printed as such; long values (images, base64 seals) are never
// printed, and would make the O(page x value) search block the JS thread for seconds.
function appears(page: Page, value: string): boolean | null {
    // Printed with decimals ("3,00" parts, "11 111,00" €): rarely there by chance. Not found
    // proves nothing (printed without decimals): the plain form decides.
    if (value.startsWith(NUMBER))
        return page.decimals.has(value.slice(NUMBER.length)) || null;
    if (value.length <= 1 || /^\d{1,4}$/.test(value) || value.length > 80)
        return null;
    const v = fold(value);
    // Short values ("FRA", a postal code) as whole words, longer ones anywhere, one OCR error
    // tolerated per 8 characters.
    if (value.length <= 5) return page.words.has(v);
    return withinDistance(page.text, v, Math.floor(v.length / 8));
}

// Each non-empty 2D-Doc field, found, missing or unchecked; undefined without page text.
export function matchPageText(
    data: Record<string, DataValue>,
    pageText: string,
): OcrMatch | undefined {
    if (!pageText.trim()) return undefined;
    const page: Page = {
        text: fold(clean(pageText)),
        words: new Set(
            [
                ...pageText.split(/[^\p{L}\p{N}]+/u),
                // Amounts printed with thousands separators ("11 111", "11.111") are one word.
                ...(pageText.match(/\d{1,3}(?:[ .\u00a0\u202f]\d{3})+/g) ?? []),
            ].map((w) => fold(clean(w))),
        ),
        // Numbers with 1 or 2 decimals, thousands separators allowed: "3,00" -> "3".
        decimals: new Set(
            (
                pageText.match(/\d+(?:[ \u00a0\u202f]\d{3})*[.,]\d{1,2}(?!\d)/g) ??
                []
            ).map((n) =>
                String(Number(n.replace(/[ \u00a0\u202f]/g, "").replace(",", "."))),
            ),
        ),
    };
    const match: OcrMatch = { found: [], missing: [], unchecked: [] };
    for (const [key, value] of Object.entries(data)) {
        const results = leaves(value)
            .map(variants)
            .filter((forms) => forms.some(Boolean)) // empty values are not fields
            .map((forms) => {
                const r = forms.map((f) => appears(page, f));
                return r.includes(true)
                    ? true
                    : r.includes(false)
                      ? false
                      : null;
            });
        if (results.length === 0) continue;
        const checked = results.filter((r) => r !== null);
        const list = !checked.length
            ? match.unchecked
            : checked.every(Boolean)
              ? match.found
              : match.missing;
        list.push(key);
    }
    return match;
}
