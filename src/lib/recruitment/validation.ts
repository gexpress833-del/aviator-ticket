import {
  DOCUMENT_TYPES,
  EDUCATION_LEVELS,
  PROVINCES_DRC,
  type DocumentType,
  type EducationLevel,
  type ProvinceDrc,
} from "./constants";

const NAME_PATTERN = /^[\p{L}\p{M}][\p{L}\p{M}'’ -]*$/u;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export type ApplicationFields = {
  lastName: string;
  postName: string;
  firstName: string;
  birthDate: string;
  phone: string;
  email: string;
  province: ProvinceDrc;
  city: string;
  commune: string;
  physicalAddress: string;
  educationLevel: EducationLevel;
  motivation: string;
  charterAccepted: true;
  privacyAccepted: true;
};

export type ApplicationFieldError = {
  ok: false;
  field: string;
  message: string;
};

export type ApplicationFieldsResult =
  | { ok: true; data: ApplicationFields }
  | ApplicationFieldError;

export function cleanText(value: unknown): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

export function cleanMultiline(value: unknown): string {
  return typeof value === "string"
    ? value.replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim()
    : "";
}

export function normalizeEmail(value: unknown): string {
  return cleanText(value).toLowerCase();
}

export function normalizePhone(value: unknown): string | null {
  if (typeof value !== "string") return null;
  let digits = value.replace(/[^0-9]/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("243")) digits = digits.slice(3);
  if (digits.startsWith("0")) digits = digits.slice(1);
  if (!/^[89][0-9]{8}$/.test(digits)) return null;
  return `+243${digits}`;
}

function parseIsoDate(value: string) {
  if (!DATE_PATTERN.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year
    || date.getUTCMonth() !== month - 1
    || date.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day, date };
}

function utcToday(now: Date) {
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
}

export function isAtLeast18(birthDate: string, now = new Date()): boolean {
  const parsed = parseIsoDate(birthDate);
  if (!parsed) return false;
  const eighteenth = new Date(
    Date.UTC(parsed.year + 18, parsed.month - 1, parsed.day),
  );
  return eighteenth <= utcToday(now);
}

export function maxBirthDateFor18(now = new Date()): string {
  const today = utcToday(now);
  const max = new Date(
    Date.UTC(today.getUTCFullYear() - 18, today.getUTCMonth(), today.getUTCDate()),
  );
  return [
    String(max.getUTCFullYear()).padStart(4, "0"),
    String(max.getUTCMonth() + 1).padStart(2, "0"),
    String(max.getUTCDate()).padStart(2, "0"),
  ].join("-");
}

export function formatFullName(fields: {
  lastName: string;
  postName: string;
  firstName: string;
}): string {
  return [fields.lastName, fields.postName, fields.firstName]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(" ");
}

export function generateTrackingCode(): string {
  const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  let raw = "";
  for (const byte of bytes) raw += alphabet[byte % alphabet.length];
  return `AMB-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
}

export function normalizeTrackingCode(value: unknown): string {
  return typeof value === "string" ? value.trim().toUpperCase() : "";
}

export function isTrackingCodeFormat(value: string): boolean {
  return /^AMB-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(value);
}

function nameField(
  raw: unknown,
  field: string,
  label: string,
): { ok: true; value: string } | ApplicationFieldError {
  const value = cleanText(raw);
  if (value.length < 2 || value.length > 80) {
    return { ok: false, field, message: `${label} doit contenir entre 2 et 80 caractères.` };
  }
  if (!NAME_PATTERN.test(value)) {
    return {
      ok: false,
      field,
      message: `${label} ne doit contenir que des lettres, espaces, apostrophes ou tirets.`,
    };
  }
  return { ok: true, value };
}

export function validateApplicationFields(
  input: Record<string, unknown>,
  now = new Date(),
): ApplicationFieldsResult {
  const lastName = nameField(input.lastName, "lastName", "Le nom");
  if (!lastName.ok) return lastName;
  const postName = nameField(input.postName, "postName", "Le postnom");
  if (!postName.ok) return postName;
  const firstName = nameField(input.firstName, "firstName", "Le prénom");
  if (!firstName.ok) return firstName;

  const birthDate = cleanText(input.birthDate);
  if (!parseIsoDate(birthDate)) {
    return { ok: false, field: "birthDate", message: "La date de naissance est invalide." };
  }
  if (birthDate > maxBirthDateFor18(now) || !isAtLeast18(birthDate, now)) {
    return {
      ok: false,
      field: "birthDate",
      message: "Tu dois avoir au moins 18 ans pour postuler.",
    };
  }

  const phone = normalizePhone(input.phone);
  if (!phone) {
    return {
      ok: false,
      field: "phone",
      message: "Numéro WhatsApp congolais invalide (ex. +243 81 234 5678).",
    };
  }

  const email = normalizeEmail(input.email);
  if (!email || email.length > 254 || !EMAIL_PATTERN.test(email)) {
    return { ok: false, field: "email", message: "Adresse e-mail invalide." };
  }

  const province = cleanText(input.province) as ProvinceDrc;
  if (!(PROVINCES_DRC as readonly string[]).includes(province)) {
    return { ok: false, field: "province", message: "Choisis une province de la RDC." };
  }

  const city = cleanText(input.city);
  if (city.length < 2 || city.length > 100) {
    return { ok: false, field: "city", message: "La ville ou le territoire est obligatoire." };
  }

  const commune = cleanText(input.commune);
  if (commune.length < 2 || commune.length > 100) {
    return { ok: false, field: "commune", message: "La commune est obligatoire." };
  }

  const physicalAddress = cleanText(input.physicalAddress);
  if (physicalAddress.length < 5 || physicalAddress.length > 200) {
    return {
      ok: false,
      field: "physicalAddress",
      message: "L’adresse physique doit contenir entre 5 et 200 caractères.",
    };
  }

  const educationLevel = cleanText(input.educationLevel) as EducationLevel;
  if (!EDUCATION_LEVELS.some((level) => level.value === educationLevel)) {
    return {
      ok: false,
      field: "educationLevel",
      message: "Choisis ton niveau d’études.",
    };
  }

  const motivation = cleanMultiline(input.motivation);
  if (motivation.length < 80 || motivation.length > 1200) {
    return {
      ok: false,
      field: "motivation",
      message: "La demande de titularisation doit contenir entre 80 et 1 200 caractères.",
    };
  }

  if (input.privacyAccepted !== true) {
    return {
      ok: false,
      field: "privacyAccepted",
      message: "Tu dois accepter le traitement de tes données pour postuler.",
    };
  }
  if (input.charterAccepted !== true) {
    return {
      ok: false,
      field: "charterAccepted",
      message: "Tu dois lire et accepter la Charte des Ambassadeurs.",
    };
  }

  return {
    ok: true,
    data: {
      lastName: lastName.value,
      postName: postName.value,
      firstName: firstName.value,
      birthDate,
      phone,
      email,
      province,
      city,
      commune,
      physicalAddress,
      educationLevel,
      motivation,
      charterAccepted: true,
      privacyAccepted: true,
    },
  };
}

export type ImageMime = "image/jpeg" | "image/png" | "image/webp";

export type ParsedImageData = {
  mime: ImageMime;
  bytes: Uint8Array;
  base64: string;
};

export function parseImageDataUrl(
  value: unknown,
  maxBytes: number,
): { ok: true; image: ParsedImageData } | { ok: false; message: string } {
  if (typeof value !== "string") {
    return { ok: false, message: "Capture manquante." };
  }
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/.exec(value);
  if (!match) {
    return { ok: false, message: "Format de capture non pris en charge." };
  }
  const mime = match[1] as ImageMime;
  const base64 = match[2].replace(/\s+/g, "");
  try {
    const binary = atob(base64);
    if (binary.length === 0) {
      return { ok: false, message: "Capture vide." };
    }
    if (binary.length > maxBytes) {
      return { ok: false, message: "Capture trop volumineuse." };
    }
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    if (!hasImageMagicBytes(mime, bytes)) {
      return { ok: false, message: "Le contenu de la capture n’est pas une image valide." };
    }
    return { ok: true, image: { mime, bytes, base64 } };
  } catch {
    return { ok: false, message: "Capture illisible." };
  }
}

function hasImageMagicBytes(mime: ImageMime, bytes: Uint8Array): boolean {
  if (mime === "image/jpeg") {
    return bytes.length > 3
      && bytes[0] === 0xff
      && bytes[1] === 0xd8
      && bytes[2] === 0xff;
  }
  if (mime === "image/png") {
    return bytes.length > 8
      && bytes[0] === 0x89
      && bytes[1] === 0x50
      && bytes[2] === 0x4e
      && bytes[3] === 0x47;
  }
  return bytes.length > 12
    && bytes[0] === 0x52
    && bytes[1] === 0x49
    && bytes[2] === 0x46
    && bytes[3] === 0x46
    && bytes[8] === 0x57
    && bytes[9] === 0x45
    && bytes[10] === 0x42
    && bytes[11] === 0x50;
}

export function validateDocumentsPayload(
  raw: unknown,
  maxBytes: number,
):
  | { ok: true; documents: Record<DocumentType, ParsedImageData> }
  | { ok: false; field: string; message: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, field: "documents", message: "Les trois captures sont obligatoires." };
  }
  const source = raw as Record<string, unknown>;
  const documents = {} as Record<DocumentType, ParsedImageData>;
  for (const type of DOCUMENT_TYPES) {
    const parsed = parseImageDataUrl(source[type], maxBytes);
    if (!parsed.ok) {
      return {
        ok: false,
        field: `documents.${type}`,
        message: `${DOCUMENT_LABELS_FOR_ERROR(type)} : ${parsed.message}`,
      };
    }
    documents[type] = parsed.image;
  }
  return { ok: true, documents };
}

function DOCUMENT_LABELS_FOR_ERROR(type: DocumentType): string {
  switch (type) {
    case "elector_card_front":
      return "Carte d’électeur (recto)";
    case "elector_card_back":
      return "Carte d’électeur (verso)";
    default:
      return "Photo passeport";
  }
}
