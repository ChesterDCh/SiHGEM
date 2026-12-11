/**
 * Generador de PDF mínimo, sin dependencias externas.
 * Utiliza las fuentes estándar Helvetica (base 14) y codificación WinAnsi,
 * suficiente para reportes tabulares con texto en español.
 */

import { deflateSync } from 'zlib';

const CP1252: Record<string, number> = {
  '€': 0x80, '‚': 0x82, 'ƒ': 0x83, '„': 0x84, '…': 0x85, '†': 0x86, '‡': 0x87,
  'ˆ': 0x88, '‰': 0x89, 'Š': 0x8a, '‹': 0x8b, 'Œ': 0x8c, 'Ž': 0x8e, '‘': 0x91,
  '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '˜': 0x98,
  '™': 0x99, 'š': 0x9a, '›': 0x9b, 'œ': 0x9c, 'ž': 0x9e, 'Ÿ': 0x9f,
};

const toWinAnsi = (value: unknown): string => {
  const text = String(value ?? '');
  let out = '';
  for (const ch of text) {
    if (ch === '\n' || ch === '\r' || ch === '\t') {
      out += ' ';
      continue;
    }
    const mapped = CP1252[ch];
    if (mapped !== undefined) out += String.fromCharCode(mapped);
    else if (ch.charCodeAt(0) >= 32 && ch.charCodeAt(0) <= 255) out += ch;
    else out += '?';
  }
  return out;
};

const escapePdfString = (value: string): string =>
  value.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

const NARROW = new Set(['i', 'l', 'j', '.', ':', ',', ';', '!', "'", '|', '(', ')', '[', ']', ' ']);
const WIDE = new Set(['m', 'w', 'M', 'W', '@', '%']);

const charWidth = (ch: string): number => {
  if (NARROW.has(ch)) return ch === ' ' ? 278 : 250;
  if (WIDE.has(ch)) return 900;
  if (/[0-9]/.test(ch)) return 556;
  if (/[A-ZÁÉÍÓÚÑÜ]/.test(ch)) return 680;
  if (/[a-záéíóúñü]/.test(ch)) return 520;
  if (ch === '·') return 278;
  return 556;
};

export const measureText = (text: unknown, size: number, bold = false): number => {
  let total = 0;
  for (const ch of String(text ?? '')) total += charWidth(ch);
  return (total / 1000) * size * (bold ? 1.03 : 1);
};

export const fitText = (text: unknown, maxWidth: number, size: number, bold = false): string => {
  const value = String(text ?? '');
  if (measureText(value, size, bold) <= maxWidth) return value;
  let result = '';
  for (const ch of value) {
    if (measureText(result + ch + '...', size, bold) > maxWidth) break;
    result += ch;
  }
  return result.length > 0 ? `${result}...` : '';
};

const rgb = (hex: string): string => {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return `${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)}`;
};

export interface TextOptions {
  size?: number;
  bold?: boolean;
  italic?: boolean;
  color?: string;
}

export interface SimplePdfOptions {
  width?: number;
  height?: number;
  marginX?: number;
  marginTop?: number;
  marginBottom?: number;
}

interface PdfImage {
  data: Buffer;
  width: number;
  height: number;
}

/** Dimensiones intrínsecas de un JPEG a partir de su marcador SOF. */
const jpegSize = (data: Buffer): { width: number; height: number } | null => {
  if (data.length < 4 || data[0] !== 0xff || data[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 9 < data.length) {
    if (data[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = data[offset + 1];
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    const length = data.readUInt16BE(offset + 2);
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: data.readUInt16BE(offset + 5), width: data.readUInt16BE(offset + 7) };
    }
    offset += 2 + length;
  }
  return null;
};

export class SimplePdf {
  readonly width: number;
  readonly height: number;
  readonly marginX: number;
  readonly marginTop: number;
  readonly marginBottom: number;

  private pages: string[] = [];
  private content: string[] = [];
  private images: PdfImage[] = [];
  private imageNames = new Map<string, string>();
  /** Posición vertical actual, medida desde el borde superior. */
  cursor = 0;

  constructor(options: SimplePdfOptions = {}) {
    this.width = options.width ?? 842;
    this.height = options.height ?? 595;
    this.marginX = options.marginX ?? 30;
    this.marginTop = options.marginTop ?? 30;
    this.marginBottom = options.marginBottom ?? 42;
    this.cursor = this.marginTop;
    this.addPage();
  }

  get contentWidth(): number {
    return this.width - this.marginX * 2;
  }

  get bottom(): number {
    return this.height - this.marginBottom;
  }

  addPage(): void {
    if (this.content.length > 0) this.pages.push(this.content.join('\n'));
    this.content = [];
    this.cursor = this.marginTop;
  }

  get pageCount(): number {
    return this.pages.length + 1;
  }

  text(x: number, baselineY: number, value: unknown, options: TextOptions = {}): void {
    const size = options.size ?? 9;
    const font = options.bold ? 'F2' : options.italic ? 'F3' : 'F1';
    const color = options.color ?? '#111827';
    const text = escapePdfString(toWinAnsi(value));
    this.content.push(
      `BT /${font} ${size} Tf ${rgb(color)} rg 1 0 0 1 ${x.toFixed(2)} ${(this.height - baselineY).toFixed(2)} Tm (${text}) Tj ET`,
    );
  }

  textRight(xRight: number, baselineY: number, value: unknown, options: TextOptions = {}): void {
    const size = options.size ?? 9;
    const width = measureText(value, size, options.bold);
    this.text(xRight - width, baselineY, value, options);
  }

  textCenter(xCenter: number, baselineY: number, value: unknown, options: TextOptions = {}): void {
    const size = options.size ?? 9;
    const width = measureText(value, size, options.bold);
    this.text(xCenter - width / 2, baselineY, value, options);
  }

  rect(x: number, topY: number, width: number, height: number, color: string): void {
    this.content.push(
      `q ${rgb(color)} rg ${x.toFixed(2)} ${(this.height - topY - height).toFixed(2)} ${width.toFixed(2)} ${height.toFixed(2)} re f Q`,
    );
  }

  line(x1: number, y1: number, x2: number, y2: number, color = '#e5e7eb', width = 0.5): void {
    this.content.push(
      `${rgb(color)} RG ${width} w ${x1.toFixed(2)} ${(this.height - y1).toFixed(2)} m ${x2.toFixed(2)} ${(this.height - y2).toFixed(2)} l S`,
    );
  }

  horizontalLine(y: number, color = '#e5e7eb', width = 0.5): void {
    this.line(this.marginX, y, this.width - this.marginX, y, color, width);
  }

  /**
   * Dibuja una imagen JPEG (data URL) en la posición indicada.
   * Devuelve false si el formato no es JPEG.
   */
  imageJpeg(x: number, topY: number, width: number, height: number, dataUrl: string | null | undefined): boolean {
    if (!dataUrl) return false;
    const match = /^data:image\/jpe?g;base64,(.+)$/i.exec(dataUrl.trim());
    if (!match) return false;
    const data = Buffer.from(match[1], 'base64');
    const size = jpegSize(data);
    if (!size) return false;
    let name = this.imageNames.get(dataUrl);
    if (!name) {
      this.images.push({ data, width: size.width, height: size.height });
      name = `Im${this.images.length}`;
      this.imageNames.set(dataUrl, name);
    }
    this.content.push(
      `q ${width.toFixed(2)} 0 0 ${height.toFixed(2)} ${x.toFixed(2)} ${(this.height - topY - height).toFixed(2)} cm /${name} Do Q`,
    );
    return true;
  }

  /** Dibuja una matriz QR como cuadrados vectoriales. */
  qr(x: number, topY: number, size: number, matrix: boolean[][], color = '#475569'): void {
    const count = matrix.length;
    if (!count) return;
    const cell = size / count;
    this.content.push(`q ${rgb(color)} rg`);
    for (let row = 0; row < count; row += 1) {
      for (let col = 0; col < count; col += 1) {
        if (!matrix[row][col]) continue;
        const px = x + col * cell;
        const py = this.height - (topY + row * cell) - cell;
        this.content.push(`${px.toFixed(2)} ${py.toFixed(2)} ${cell.toFixed(2)} ${cell.toFixed(2)} re f`);
      }
    }
    this.content.push('Q');
  }

  stampFooters(
    leftText: string,
    options: { rightText?: string; qr?: boolean[][]; qrSize?: number; watermark?: string } = {},
  ): void {
    if (this.content.length > 0) {
      this.pages.push(this.content.join('\n'));
      this.content = [];
    }
    const total = this.pages.length;
    this.pages = this.pages.map((stream, index) => {
      const baseline = this.height - 22;
      const qrSize = options.qrSize ?? 36;
      const hasQr = Boolean(options.qr);
      const qrX = this.width - this.marginX - qrSize;
      const qrTop = this.height - qrSize - 6;
      const left = escapePdfString(toWinAnsi(leftText));
      const maxLeft = (hasQr ? qrX - 8 : this.width - this.marginX) - this.marginX;
      const rightText = options.rightText ?? `Página ${index + 1} de ${total}`;
      const right = escapePdfString(toWinAnsi(rightText));
      const rightX = (hasQr ? qrX - 6 : this.width - this.marginX) - measureText(rightText, 7);
      const parts = [
        `0.85 0.88 0.92 RG 0.5 w ${this.marginX.toFixed(2)} ${(this.height - 12).toFixed(2)} m ${(this.width - this.marginX).toFixed(2)} ${(this.height - 12).toFixed(2)} l S`,
        `BT /F1 7 Tf 0.42 0.45 0.5 rg 1 0 0 1 ${this.marginX.toFixed(2)} ${baseline.toFixed(2)} Tm (${fitText(left, maxLeft, 7)}) Tj ET`,
        `BT /F1 7 Tf 0.42 0.45 0.5 rg 1 0 0 1 ${rightX.toFixed(2)} ${baseline.toFixed(2)} Tm (${right}) Tj ET`,
      ];
      if (options.watermark) {
        const mark = escapePdfString(toWinAnsi(options.watermark));
        parts.push(
          `BT /F1 8 Tf 0.82 0.85 0.9 rg 1 0 0 1 ${this.marginX.toFixed(2)} ${(this.height - 34).toFixed(2)} Tm (${mark}) Tj ET`,
        );
      }
      if (hasQr && options.qr) {
        const count = options.qr.length;
        const cell = qrSize / count;
        parts.push('q 0.35 0.4 0.48 rg');
        for (let row = 0; row < count; row += 1) {
          for (let col = 0; col < count; col += 1) {
            if (!options.qr[row][col]) continue;
            const px = qrX + col * cell;
            const py = this.height - (qrTop + row * cell) - cell;
            parts.push(`${px.toFixed(2)} ${py.toFixed(2)} ${cell.toFixed(2)} ${cell.toFixed(2)} re f`);
          }
        }
        parts.push('Q');
      }
      return `${stream}\n${parts.join('\n')}`;
    });
  }

  build(): Buffer {
    if (this.content.length > 0) {
      this.pages.push(this.content.join('\n'));
      this.content = [];
    }
    const pageCount = this.pages.length;
    const fontBase = 3 + pageCount * 2;
    const imageBase = fontBase + 3;
    const objects: string[] = [];

    objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
    const kids = this.pages.map((_, index) => `${3 + index * 2} 0 R`).join(' ');
    objects[2] = `<< /Type /Pages /Kids [${kids}] /Count ${pageCount} >>`;

    const xObjects = this.images.length
      ? ` /XObject << ${this.images.map((_, index) => `/Im${index + 1} ${imageBase + index} 0 R`).join(' ')} >>`
      : '';

    this.pages.forEach((stream, index) => {
      const pageObject = 3 + index * 2;
      const contentObject = 4 + index * 2;
      const compressed = deflateSync(Buffer.from(stream, 'latin1'));
      objects[pageObject] =
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${this.width} ${this.height}] ` +
        `/Resources << /Font << /F1 ${fontBase} 0 R /F2 ${fontBase + 1} 0 R /F3 ${fontBase + 2} 0 R >>${xObjects} >> ` +
        `/Contents ${contentObject} 0 R >>`;
      objects[contentObject] = `<< /Length ${compressed.length} /Filter /FlateDecode >>\nstream\n${compressed.toString('latin1')}\nendstream`;
    });

    objects[fontBase] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
    objects[fontBase + 1] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
    objects[fontBase + 2] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>';

    this.images.forEach((image, index) => {
      objects[imageBase + index] =
        `<< /Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.data.length} >>\n` +
        `stream\n${image.data.toString('latin1')}\nendstream`;
    });

    const total = fontBase + 2 + this.images.length;
    let pdf = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
    const offsets: number[] = [];
    for (let index = 1; index <= total; index++) {
      offsets[index] = Buffer.byteLength(pdf, 'latin1');
      pdf += `${index} 0 obj\n${objects[index]}\nendobj\n`;
    }
    const xrefOffset = Buffer.byteLength(pdf, 'latin1');
    pdf += `xref\n0 ${total + 1}\n0000000000 65535 f \n`;
    for (let index = 1; index <= total; index++) {
      pdf += `${String(offsets[index]).padStart(10, '0')} 00000 n \n`;
    }
    pdf += `trailer\n<< /Size ${total + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
    return Buffer.from(pdf, 'latin1');
  }
}
