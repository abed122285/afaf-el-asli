/**
 * Authoritative Algeria Administrative Reference (Phase 4)
 *
 * Source:
 *   - Loi n° 26-06 du 4 avril 2026 (Journal Officiel de la République Algérienne N° 25, 5 avril 2026)
 *   - Décret présidentiel n° 26-206 du 25 mai 2026 (Journal Officiel N° 40, 3 juin 2026)
 *   - Total: 69 Wilayas (01-58 historic + 59-69 transition wilayas) and 1,541 Communes.
 *
 * Policy:
 *   - All 69 wilaya codes & bilingual AR/FR names are verified from the Official Journal.
 *   - Communes are NOT fabricated: use importVerifiedCommunes() to load an authoritative
 *     1,541-commune dataset with source/version/retrieval metadata.
 */

export const ALGERIA_GEO_DATASET_META = Object.freeze({
  datasetSource:
    "JORADP Loi n° 26-06 (2026-04-04, JO N° 25) & Décret présidentiel n° 26-206 (2026-05-25, JO N° 40)",
  datasetVersion: "DZ-2026.06-69W",
  retrievedAt: "2026-12-08T16:33:00Z",
  totalWilayas: 69,
  totalOfficialCommunes: 1541,
  communesImportedByDefault: 0,
});

const RAW_WILAYAS = [
  ["01", "أدرار", "Adrar", false, null],
  ["02", "الشلف", "Chlef", false, null],
  ["03", "الأغواط", "Laghouat", false, null],
  ["04", "أم البواقي", "Oum El Bouaghi", false, null],
  ["05", "باتنة", "Batna", false, null],
  ["06", "بجاية", "Béjaïa", false, null],
  ["07", "بسكرة", "Biskra", false, null],
  ["08", "بشار", "Béchar", false, null],
  ["09", "البليدة", "Blida", false, null],
  ["10", "البويرة", "Bouira", false, null],
  ["11", "تمنراست", "Tamanrasset", false, null],
  ["12", "تبسة", "Tébessa", false, null],
  ["13", "تلمسان", "Tlemcen", false, null],
  ["14", "تيارت", "Tiaret", false, null],
  ["15", "تيزي وزو", "Tizi Ouzou", false, null],
  ["16", "الجزائر", "Alger", false, null],
  ["17", "الجلفة", "Djelfa", false, null],
  ["18", "جيجل", "Jijel", false, null],
  ["19", "سطيف", "Sétif", false, null],
  ["20", "سعيدة", "Saïda", false, null],
  ["21", "سكيكدة", "Skikda", false, null],
  ["22", "سيدي بلعباس", "Sidi Bel Abbès", false, null],
  ["23", "عنابة", "Annaba", false, null],
  ["24", "قالمة", "Guelma", false, null],
  ["25", "قسنطينة", "Constantine", false, null],
  ["26", "المدية", "Médéa", false, null],
  ["27", "مستغانم", "Mostaganem", false, null],
  ["28", "المسيلة", "M'Sila", false, null],
  ["29", "معسكر", "Mascara", false, null],
  ["30", "ورقلة", "Ouargla", false, null],
  ["31", "وهران", "Oran", false, null],
  ["32", "البيض", "El Bayadh", false, null],
  ["33", "إليزي", "Illizi", false, null],
  ["34", "برج بوعريريج", "Bordj Bou Arréridj", false, null],
  ["35", "بومرداس", "Boumerdès", false, null],
  ["36", "الطارف", "El Tarf", false, null],
  ["37", "تندوف", "Tindouf", false, null],
  ["38", "تيسمسيلت", "Tissemsilt", false, null],
  ["39", "الوادي", "El Oued", false, null],
  ["40", "خنشلة", "Khenchela", false, null],
  ["41", "سوق أهراس", "Souk Ahras", false, null],
  ["42", "تيبازة", "Tipaza", false, null],
  ["43", "ميلة", "Mila", false, null],
  ["44", "عين الدفلى", "Aïn Defla", false, null],
  ["45", "النعامة", "Naâma", false, null],
  ["46", "عين تموشنت", "Aïn Témouchent", false, null],
  ["47", "غرداية", "Ghardaïa", false, null],
  ["48", "غليزان", "Relizane", false, null],
  ["49", "تيميمون", "Timimoun", false, null],
  ["50", "برج باجي مختار", "Bordj Badji Mokhtar", false, null],
  ["51", "أولاد جلال", "Ouled Djellal", false, null],
  ["52", "بني عباس", "Béni Abbès", false, null],
  ["53", "عين صالح", "In Salah", false, null],
  ["54", "عين قزام", "In Guezzam", false, null],
  ["55", "تقرت", "Touggourt", false, null],
  ["56", "جانت", "Djanet", false, null],
  ["57", "المغير", "El M'Ghair", false, null],
  ["58", "المنيعة", "El Meniaa", false, null],
  ["59", "أفلو", "Aflou", true, "03"],
  ["60", "بريكة", "Barika", true, "05"],
  ["61", "القنطرة", "El Kantara", true, "07"],
  ["62", "بئر العاتر", "Bir El Ater", true, "12"],
  ["63", "العريشة", "El Aricha", true, "13"],
  ["64", "قصر الشلالة", "Ksar Chellala", true, "14"],
  ["65", "عين وسارة", "Aïn Oussara", true, "17"],
  ["66", "مسعد", "Messaad", true, "17"],
  ["67", "قصر البخاري", "Ksar El Boukhari", true, "26"],
  ["68", "بوسعادة", "Bou Saâda", true, "28"],
  ["69", "الأبيض سيدي الشيخ", "El Abiodh Sidi Cheikh", true, "32"],
];

export const VERIFIED_ALGERIA_WILAYAS = Object.freeze(
  RAW_WILAYAS.map(([code, nameAr, nameFr, isTransitionWilaya, parentWilayaCode]) =>
    Object.freeze({
      code,
      nameAr,
      nameFr,
      isTransitionWilaya,
      parentWilayaCode,
      datasetSource: ALGERIA_GEO_DATASET_META.datasetSource,
      datasetVersion: ALGERIA_GEO_DATASET_META.datasetVersion,
      retrievedAt: ALGERIA_GEO_DATASET_META.retrievedAt,
    }),
  ),
);

/**
 * Normalizes and validates legitimate Algerian local and international phone numbers
 * (mobile 05/06/07 and landline 02/03/04, with optional spaces, dashes, dots, +213, 00213).
 * Returns E.164 format (+213XXXXXXXXX or +213XXXXXXXX).
 */
export function normalizeAlgerianPhone(rawInput) {
  if (typeof rawInput !== "string") {
    throw new Error("Phone number is required");
  }
  const stripped = rawInput.replace(/[\s().-]/g, "");
  let national = null;

  if (stripped.startsWith("+213")) {
    national = stripped.slice(4);
  } else if (stripped.startsWith("00213")) {
    national = stripped.slice(5);
  } else if (stripped.startsWith("0")) {
    national = stripped.slice(1);
  } else {
    throw new Error("Invalid Algerian phone format");
  }

  // Mobile: 9 digits starting with 5, 6, or 7 (e.g., 0550123456 -> +213550123456)
  // Landline: 8 digits starting with 2, 3, or 4 (e.g., 021123456 -> +21321123456)
  const isMobile = /^[567]\d{8}$/.test(national);
  const isLandline = /^[234]\d{7}$/.test(national);
  if (!isMobile && !isLandline) {
    throw new Error("Invalid Algerian phone number");
  }
  return `+213${national}`;
}
