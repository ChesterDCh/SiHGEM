/**
 * Generador mínimo de códigos QR (modo byte, corrección de errores L,
 * versiones 1 a 5) sin dependencias externas. Devuelve la matriz de módulos.
 */

const DATA_CODEWORDS = [0, 19, 34, 55, 80, 108];
const EC_CODEWORDS = [0, 7, 10, 15, 20, 26];
const PATTERN_POSITIONS: number[][] = [[], [6, 18], [6, 22], [6, 26], [6, 30]];

// GF(256) con polinomio primitivo 0x11d
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(() => {
  let value = 1;
  for (let i = 0; i < 255; i += 1) {
    EXP[i] = value;
    LOG[value] = i;
    value <<= 1;
    if (value & 0x100) value ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) EXP[i] = EXP[i - 255];
})();

const gfMul = (a: number, b: number): number => (a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]]);

const generatorPoly = (degree: number): number[] => {
  let poly = [1];
  for (let i = 0; i < degree; i += 1) {
    const next = new Array<number>(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], EXP[i]);
    }
    poly = next;
  }
  return poly;
};

const rsEncode = (data: number[], ecLength: number): number[] => {
  const gen = generatorPoly(ecLength);
  const remainder = new Array<number>(ecLength).fill(0);
  for (const byte of data) {
    const factor = byte ^ remainder[0];
    remainder.shift();
    remainder.push(0);
    for (let i = 0; i < ecLength; i += 1) remainder[i] ^= gfMul(gen[i + 1], factor);
  }
  return remainder;
};

const bchDigit = (value: number): number => {
  let digit = 0;
  while (value !== 0) {
    digit += 1;
    value >>>= 1;
  }
  return digit;
};

const G15 = 0x537;
const G15_MASK = 0x5412;

const bchTypeInfo = (data: number): number => {
  let value = data << 10;
  while (bchDigit(value) - bchDigit(G15) >= 0) value ^= G15 << (bchDigit(value) - bchDigit(G15));
  return ((data << 10) | value) ^ G15_MASK;
};

export interface QrResult {
  size: number;
  modules: boolean[][];
  version: number;
}

export function generateQr(text: string): QrResult {
  let bytes = [...Buffer.from(text, 'utf8')];
  let version = 0;
  for (let candidate = 1; candidate <= 5; candidate += 1) {
    if (bytes.length <= DATA_CODEWORDS[candidate] - 2) {
      version = candidate;
      break;
    }
  }
  if (!version) {
    version = 5;
    let cut = text;
    while (Buffer.byteLength(cut, 'utf8') > DATA_CODEWORDS[5] - 2) cut = cut.slice(0, -1);
    bytes = [...Buffer.from(cut, 'utf8')];
  }

  const dataCodewords = DATA_CODEWORDS[version];
  const ecLength = EC_CODEWORDS[version];

  // Flujo de bits: modo byte (0100) + longitud + datos
  const bits: number[] = [];
  const push = (value: number, length: number) => {
    for (let i = length - 1; i >= 0; i -= 1) bits.push((value >>> i) & 1);
  };
  push(4, 4);
  push(bytes.length, 8);
  for (const byte of bytes) push(byte, 8);

  const capacity = dataCodewords * 8;
  for (let i = 0; i < 4 && bits.length < capacity; i += 1) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const codewords: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let value = 0;
    for (let j = 0; j < 8; j += 1) value = (value << 1) | bits[i + j];
    codewords.push(value);
  }
  const pads = [0xec, 0x11];
  let padIndex = 0;
  while (codewords.length < dataCodewords) codewords.push(pads[padIndex++ % 2]);

  const finalCodewords = [...codewords, ...rsEncode(codewords, ecLength)];
  const size = 21 + (version - 1) * 4;
  const modules: Array<Array<boolean | null>> = Array.from({ length: size }, () =>
    new Array<boolean | null>(size).fill(null),
  );

  // Patrones localizadores con separadores
  const placeProbe = (row: number, col: number) => {
    for (let r = -1; r <= 7; r += 1) {
      if (row + r <= -1 || size <= row + r) continue;
      for (let c = -1; c <= 7; c += 1) {
        if (col + c <= -1 || size <= col + c) continue;
        modules[row + r][col + c] =
          (0 <= r && r <= 6 && (c === 0 || c === 6)) ||
          (0 <= c && c <= 6 && (r === 0 || r === 6)) ||
          (2 <= r && r <= 4 && 2 <= c && c <= 4);
      }
    }
  };
  placeProbe(0, 0);
  placeProbe(size - 7, 0);
  placeProbe(0, size - 7);

  // Patrones de sincronización
  for (let row = 8; row < size - 8; row += 1) {
    if (modules[row][6] === null) modules[row][6] = row % 2 === 0;
  }
  for (let col = 8; col < size - 8; col += 1) {
    if (modules[6][col] === null) modules[6][col] = col % 2 === 0;
  }

  // Patrones de alineación
  const positions = PATTERN_POSITIONS[version - 1];
  for (const rowPos of positions) {
    for (const colPos of positions) {
      if (modules[rowPos][colPos] !== null) continue;
      for (let r = -2; r <= 2; r += 1) {
        for (let c = -2; c <= 2; c += 1) {
          modules[rowPos + r][colPos + c] =
            r === -2 || r === 2 || c === -2 || c === 2 || (r === 0 && c === 0);
        }
      }
    }
  }

  // Información de formato: nivel L (01) y máscara 0
  const formatBits = bchTypeInfo((1 << 3) | 0);
  for (let i = 0; i < 15; i += 1) {
    const dark = ((formatBits >> i) & 1) === 1;
    if (i < 6) modules[i][8] = dark;
    else if (i < 8) modules[i + 1][8] = dark;
    else modules[size - 15 + i][8] = dark;

    if (i < 8) modules[8][size - i - 1] = dark;
    else if (i < 9) modules[8][15 - i - 1 + 1] = dark;
    else modules[8][15 - i - 1] = dark;
  }
  modules[size - 8][8] = true;

  // Colocación de datos en zigzag con máscara 0: (fila + columna) % 2 === 0
  let byteIndex = 0;
  let bitIndex = 7;
  let row = size - 1;
  let direction = -1;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col -= 1;
    for (;;) {
      for (let c = 0; c < 2; c += 1) {
        if (modules[row][col - c] !== null) continue;
        let dark = false;
        if (byteIndex < finalCodewords.length) {
          dark = ((finalCodewords[byteIndex] >>> bitIndex) & 1) === 1;
        }
        if ((row + col - c) % 2 === 0) dark = !dark;
        modules[row][col - c] = dark;
        bitIndex -= 1;
        if (bitIndex === -1) {
          byteIndex += 1;
          bitIndex = 7;
        }
      }
      row += direction;
      if (row < 0 || size <= row) {
        row -= direction;
        direction = -direction;
        break;
      }
    }
  }

  return {
    size,
    version,
    modules: modules.map((line) => line.map((value) => value === true)),
  };
}
