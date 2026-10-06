import { describe, expect, it } from "vitest";

import { detectImageType } from "@/lib/image";
import { sanitizeSearch, searchDigits } from "@/lib/search";
import { clientSchema } from "@/lib/validation/client";

const bytes = (...values: number[]) => new Uint8Array([...values, ...new Array(16).fill(0)]);
const ascii = (text: string) => [...text].map((char) => char.charCodeAt(0));

describe("detectImageType (tipo real por bytes)", () => {
  it("reconoce JPEG, PNG y WEBP por su firma", () => {
    expect(detectImageType(bytes(0xff, 0xd8, 0xff, 0xe0))?.mime).toBe("image/jpeg");
    expect(detectImageType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))?.mime).toBe("image/png");
    expect(detectImageType(bytes(...ascii("RIFF"), 0, 0, 0, 0, ...ascii("WEBP")))?.mime).toBe("image/webp");
  });

  it("rechaza un ejecutable, un PDF, un SVG o un GIF aunque se llamen .jpg", () => {
    expect(detectImageType(bytes(...ascii("MZ")))).toBeNull();
    expect(detectImageType(bytes(...ascii("%PDF-1.7")))).toBeNull();
    expect(detectImageType(bytes(...ascii("<svg xmlns")))).toBeNull();
    expect(detectImageType(bytes(...ascii("GIF89a")))).toBeNull();
    expect(detectImageType(bytes(...ascii("RIFF"), 0, 0, 0, 0, ...ascii("WAVE")))).toBeNull();
    expect(detectImageType(new Uint8Array())).toBeNull();
  });
});

describe("sanitizeSearch", () => {
  it("conserva nombres con tildes y teléfonos", () => {
    expect(sanitizeSearch("  José  Muñoz ")).toBe("José Muñoz");
    expect(sanitizeSearch("+56 9 1234-5678")).toBe("+56 9 1234-5678");
  });

  it("elimina caracteres que alterarían un filtro de PostgREST", () => {
    expect(sanitizeSearch("x,id.eq.1)")).toBe("x id.eq.1");
    expect(sanitizeSearch("a*%\\:\"(b")).toBe("a b");
  });

  it("limita el largo", () => {
    expect(sanitizeSearch("a".repeat(200))).toHaveLength(60);
  });

  it("extrae dígitos para buscar teléfonos", () => {
    expect(searchDigits("9 1234-5678")).toBe("912345678");
  });
});

describe("clientSchema", () => {
  const base = { fullName: "Matías Rojas", phone: "9 1234 5678", notes: "", isFavorite: false, marketingConsent: false };

  it("normaliza el teléfono a E.164", () => {
    expect(clientSchema.parse(base).phone).toBe("+56912345678");
  });

  it("exige nombre y teléfono válido", () => {
    expect(clientSchema.safeParse({ ...base, fullName: " " }).success).toBe(false);
    expect(clientSchema.safeParse({ ...base, phone: "" }).success).toBe(false);
    expect(clientSchema.safeParse({ ...base, phone: "123" }).success).toBe(false);
  });
});
