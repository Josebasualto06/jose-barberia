/**
 * Dibuja el reporte mensual en PDF (A4). pdf-lib trae las fuentes estándar como datos JS:
 * no lee archivos del disco, así que funciona igual en local y en Vercel.
 */
import { PDFDocument, type PDFFont, type PDFPage, rgb, StandardFonts } from "pdf-lib";

import type { MonthlyReport, Table } from "@/lib/reports";

const [WIDTH, HEIGHT] = [595.28, 841.89];
const MARGIN = 50;
const CONTENT = WIDTH - 2 * MARGIN;
const INK = rgb(0.1, 0.1, 0.1);
const MUTED = rgb(0.4, 0.4, 0.4);
const RULE = rgb(0.85, 0.85, 0.85);

/** Las fuentes estándar del PDF solo cubren WinAnsi (latín): lo demás se reemplaza en vez de fallar. */
export function toWinAnsi(text: string, supported: ReadonlySet<number>): string {
  return [...text.replace(/−/g, "-").replace(/[‘’]/g, "'").replace(/[“”]/g, '"')]
    .map((char) => (supported.has(char.codePointAt(0)!) ? char : "?"))
    .join("");
}

/** Corta un texto en líneas que caben en `width`. */
export function wrapText(text: string, font: PDFFont, size: number, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && font.widthOfTextAtSize(candidate, size) > width) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

class Writer {
  private page: PDFPage;
  private y = HEIGHT - MARGIN;

  constructor(
    private readonly doc: PDFDocument,
    private readonly regular: PDFFont,
    private readonly bold: PDFFont,
    private readonly charset: ReadonlySet<number>,
  ) {
    this.page = doc.addPage([WIDTH, HEIGHT]);
  }

  private ensure(height: number) {
    if (this.y - height >= MARGIN) return;
    this.page = this.doc.addPage([WIDTH, HEIGHT]);
    this.y = HEIGHT - MARGIN;
  }

  private draw(text: string, x: number, y: number, size: number, bold = false, color = INK) {
    this.page.drawText(text, { x, y, size, font: bold ? this.bold : this.regular, color });
  }

  private fit(text: string, size: number, width: number, bold = false): string {
    const font = bold ? this.bold : this.regular;
    let value = toWinAnsi(text, this.charset);
    if (font.widthOfTextAtSize(value, size) <= width) return value;
    while (value.length > 1 && font.widthOfTextAtSize(`${value}…`, size) > width) value = value.slice(0, -1);
    return `${value}…`;
  }

  paragraph(text: string, { size = 10, bold = false, color = INK, gap = 4 } = {}) {
    const lines = wrapText(toWinAnsi(text, this.charset), bold ? this.bold : this.regular, size, CONTENT);
    for (const line of lines) {
      this.ensure(size + gap);
      this.y -= size;
      this.draw(line, MARGIN, this.y, size, bold, color);
      this.y -= gap;
    }
  }

  space(points: number) {
    this.y -= points;
  }

  rule() {
    this.ensure(8);
    this.page.drawLine({ start: { x: MARGIN, y: this.y }, end: { x: WIDTH - MARGIN, y: this.y }, thickness: 0.5, color: RULE });
    this.y -= 8;
  }

  /** Indicadores en dos columnas: etiqueta, valor grande y detalle (comparación). */
  kpis(items: MonthlyReport["kpis"]) {
    const column = CONTENT / 2;
    for (let index = 0; index < items.length; index += 2) {
      this.ensure(46);
      items.slice(index, index + 2).forEach((item, offset) => {
        const x = MARGIN + offset * column;
        this.draw(this.fit(item.label, 9, column - 10), x, this.y - 9, 9, false, MUTED);
        this.draw(this.fit(item.value, 16, column - 10, true), x, this.y - 28, 16, true);
        if (item.detail) this.draw(this.fit(item.detail, 8, column - 10), x, this.y - 40, 8, false, MUTED);
      });
      this.y -= 50;
    }
  }

  /** Tabla simple: la primera columna se lleva el ancho sobrante; las demás miden 85 pt. */
  table(title: string, table: Table, empty: string) {
    this.ensure(40);
    this.paragraph(title, { size: 12, bold: true, gap: 6 });
    if (table.rows.length === 0) {
      this.paragraph(empty, { size: 9, color: MUTED });
      return;
    }
    const fixed = 85;
    const widths = table.headers.map((_, index) => (index === 0 ? CONTENT - fixed * (table.headers.length - 1) : fixed));
    const row = (cells: string[], bold: boolean, color = INK) => {
      this.ensure(16);
      this.y -= 11;
      let x = MARGIN;
      cells.forEach((cell, index) => {
        const text = this.fit(cell, 9, widths[index]! - 6, bold);
        const font = bold ? this.bold : this.regular;
        const offset = table.align[index] === "right" ? widths[index]! - font.widthOfTextAtSize(text, 9) : 0;
        this.draw(text, x + offset, this.y, 9, bold, color);
        x += widths[index]!;
      });
      this.y -= 5;
    };
    row(table.headers, true, MUTED);
    this.rule();
    for (const cells of table.rows) row(cells, false);
  }
}

export async function renderMonthlyReportPdf(report: MonthlyReport): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(report.title);
  doc.setLanguage("es-CL");
  doc.setCreator("JB Barbería");
  doc.setProducer("JB Barbería");
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const writer = new Writer(doc, regular, bold, new Set(regular.getCharacterSet()));

  writer.paragraph(report.title, { size: 20, bold: true, gap: 6 });
  writer.paragraph(report.subtitle, { size: 10, color: MUTED });
  writer.space(10);
  writer.rule();
  writer.space(4);
  writer.kpis(report.kpis);
  writer.space(6);
  writer.table("Ingresos por servicio", report.services, "Sin cortes completados en el mes.");
  writer.space(14);
  writer.table("Por día de la semana", report.weekdays, "Sin cortes completados en el mes.");
  writer.space(18);
  for (const note of report.footnotes) writer.paragraph(note, { size: 8, color: MUTED, gap: 3 });

  return doc.save();
}
