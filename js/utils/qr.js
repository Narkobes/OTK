// qr.js - Minimal QR Code Generator (Byte Mode, Versions 2 & 4, EC Level L)
// No external dependencies. Produces scannable QR codes on a <canvas>.

// ---------------------------------------------------------------------------
// Galois Field GF(256) arithmetic with primitive polynomial 0x11D
// ---------------------------------------------------------------------------

const GF_EXP = new Uint8Array(512); // anti-log table
const GF_LOG = new Uint8Array(256); // log table

(function initGaloisField() {
  let val = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = val;
    GF_LOG[val] = i;
    val <<= 1;
    if (val >= 256) val ^= 0x11D; // x^8 + x^4 + x^3 + x^2 + 1
  }
  // Duplicate so we can index up to 511 without modular reduction
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

// ---------------------------------------------------------------------------
// Reed-Solomon: generate EC codewords
// ---------------------------------------------------------------------------

/** Build generator polynomial of given degree (as array of coefficients in GF(256)). */
function rsGeneratorPoly(degree) {
  let gen = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(gen.length + 1);
    const factor = GF_EXP[i]; // (x - alpha^i)
    for (let j = 0; j < gen.length; j++) {
      next[j] ^= gen[j];
      next[j + 1] ^= gfMul(gen[j], factor);
    }
    gen = next;
  }
  return gen;
}

/** Compute RS error correction codewords for data. */
function rsEncode(data, ecCount) {
  const gen = rsGeneratorPoly(ecCount);
  const result = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i++) {
    const coeff = data[i] ^ result[0];
    // shift result left by 1
    for (let j = 0; j < ecCount - 1; j++) {
      result[j] = result[j + 1];
    }
    result[ecCount - 1] = 0;
    // XOR with generator * coeff
    for (let j = 0; j < ecCount; j++) {
      result[j] ^= gfMul(gen[j + 1], coeff);
    }
  }
  return result;
}

// ---------------------------------------------------------------------------
// QR version parameters (Level L only)
// ---------------------------------------------------------------------------

// Version info: { size, totalCodewords, ecCodewordsPerBlock, numBlocks, dataCodewords }
// alignPositions: row/col center coordinates for alignment patterns (from QR spec Table E.1)
const VERSION_INFO = {
  2: { size: 25, totalCW: 44, ecPerBlock: 10, blocks: 1, dataCW: 34, alignPositions: [6, 18] },
  4: { size: 33, totalCW: 100, ecPerBlock: 20, blocks: 1, dataCW: 80, alignPositions: [6, 26] },
  6: { size: 41, totalCW: 172, ecPerBlock: 18, blocks: 2, dataCW: 136, alignPositions: [6, 34] },
};

// Capacity in byte-mode characters (Level L)
// V2-L: 32 bytes, V4-L: 78 bytes, V6-L: 134 bytes
const VERSION_CAPACITY = { 2: 32, 4: 78, 6: 134 };

/** Pick the smallest version that fits the data. */
function pickVersion(dataLen) {
  if (dataLen <= VERSION_CAPACITY[2]) return 2;
  if (dataLen <= VERSION_CAPACITY[4]) return 4;
  if (dataLen <= VERSION_CAPACITY[6]) return 6;
  throw new Error('Data too long for supported QR versions (max ' + VERSION_CAPACITY[6] + ' bytes)');
}

// ---------------------------------------------------------------------------
// Data encoding (Byte mode only)
// ---------------------------------------------------------------------------

function encodeData(text, version) {
  const info = VERSION_INFO[version];
  const dataBytes = new Uint8Array(info.dataCW);
  const utf8 = new TextEncoder().encode(text);
  const charCountBits = version <= 9 ? 8 : 16; // always 8 for versions 1-9

  // Build bit stream
  let bits = [];
  function pushBits(value, count) {
    for (let i = count - 1; i >= 0; i--) {
      bits.push((value >> i) & 1);
    }
  }

  // Mode indicator: 0100 = byte mode
  pushBits(0b0100, 4);
  // Character count
  pushBits(utf8.length, charCountBits);
  // Data
  for (let i = 0; i < utf8.length; i++) {
    pushBits(utf8[i], 8);
  }
  // Terminator (up to 4 zero bits)
  const totalDataBits = info.dataCW * 8;
  const terminatorLen = Math.min(4, totalDataBits - bits.length);
  pushBits(0, terminatorLen);

  // Pad to byte boundary
  while (bits.length % 8 !== 0) {
    bits.push(0);
  }

  // Convert bits to bytes
  let byteIdx = 0;
  for (let i = 0; i < bits.length && byteIdx < info.dataCW; i += 8) {
    let byte = 0;
    for (let b = 0; b < 8; b++) {
      byte = (byte << 1) | (bits[i + b] || 0);
    }
    dataBytes[byteIdx++] = byte;
  }

  // Pad codewords: alternate 0xEC and 0x11
  const padCW = [0xEC, 0x11];
  let padIdx = 0;
  while (byteIdx < info.dataCW) {
    dataBytes[byteIdx++] = padCW[padIdx % 2];
    padIdx++;
  }

  return dataBytes;
}

// ---------------------------------------------------------------------------
// Interleave data + EC codewords
// ---------------------------------------------------------------------------

function computeFinalMessage(dataBytes, version) {
  const info = VERSION_INFO[version];
  const { ecPerBlock, blocks, dataCW, totalCW } = info;
  const ecTotal = totalCW - dataCW;

  // For versions with 2 blocks, we need to split data across blocks
  // V6-L: 2 blocks, each with 68 data codewords, 18 EC codewords
  const dataPerBlock = Math.floor(dataCW / blocks);

  const dataBlocks = [];
  const ecBlocks = [];

  let offset = 0;
  for (let b = 0; b < blocks; b++) {
    // Last block(s) may have one extra codeword in some configurations
    // For our supported versions this is even, but handle it properly
    const blockDataCount = (b < blocks - (dataCW % blocks || 0))
      ? dataPerBlock
      : dataPerBlock + (dataCW % blocks ? 1 : 0);
    const blockData = dataBytes.slice(offset, offset + blockDataCount);
    offset += blockDataCount;
    dataBlocks.push(blockData);
    ecBlocks.push(rsEncode(blockData, ecPerBlock));
  }

  // Interleave data codewords
  const result = [];
  const maxDataLen = Math.max(...dataBlocks.map(b => b.length));
  for (let i = 0; i < maxDataLen; i++) {
    for (let b = 0; b < blocks; b++) {
      if (i < dataBlocks[b].length) {
        result.push(dataBlocks[b][i]);
      }
    }
  }

  // Interleave EC codewords
  for (let i = 0; i < ecPerBlock; i++) {
    for (let b = 0; b < blocks; b++) {
      result.push(ecBlocks[b][i]);
    }
  }

  return new Uint8Array(result);
}

// ---------------------------------------------------------------------------
// QR matrix construction
// ---------------------------------------------------------------------------

const DARK = 1;
const LIGHT = 0;
const UNSET = -1;

function createMatrix(size) {
  const matrix = [];
  for (let r = 0; r < size; r++) {
    matrix.push(new Int8Array(size).fill(UNSET));
  }
  return matrix;
}

/** Place a finder pattern with top-left corner at (row, col). */
function placeFinderPattern(matrix, row, col) {
  const pattern = [
    [1,1,1,1,1,1,1],
    [1,0,0,0,0,0,1],
    [1,0,1,1,1,0,1],
    [1,0,1,1,1,0,1],
    [1,0,1,1,1,0,1],
    [1,0,0,0,0,0,1],
    [1,1,1,1,1,1,1],
  ];
  for (let r = 0; r < 7; r++) {
    for (let c = 0; c < 7; c++) {
      const mr = row + r;
      const mc = col + c;
      if (mr >= 0 && mr < matrix.length && mc >= 0 && mc < matrix.length) {
        matrix[mr][mc] = pattern[r][c];
      }
    }
  }
}

/** Place separator (white) around a finder pattern. */
function placeSeparators(matrix) {
  const n = matrix.length;
  // Around top-left finder
  for (let i = 0; i < 8; i++) {
    if (i < n) {
      if (7 < n) matrix[i][7] = LIGHT; // right column
      if (7 < n) matrix[7][i] = LIGHT; // bottom row
    }
  }
  // Around top-right finder
  for (let i = 0; i < 8; i++) {
    if (i < n) {
      if (n - 8 >= 0) matrix[i][n - 8] = LIGHT;
      matrix[7][n - 1 - i] = LIGHT;
    }
  }
  // Around bottom-left finder
  for (let i = 0; i < 8; i++) {
    if (i < n) {
      matrix[n - 8][i] = LIGHT;
      if (n - 1 - i >= 0) matrix[n - 1 - i][7] = LIGHT;
    }
  }
}

/** Place alignment pattern centered at (row, col). */
function placeAlignmentPattern(matrix, centerRow, centerCol) {
  const pattern = [
    [1,1,1,1,1],
    [1,0,0,0,1],
    [1,0,1,0,1],
    [1,0,0,0,1],
    [1,1,1,1,1],
  ];
  for (let r = -2; r <= 2; r++) {
    for (let c = -2; c <= 2; c++) {
      matrix[centerRow + r][centerCol + c] = pattern[r + 2][c + 2];
    }
  }
}

/** Returns true if (row,col) overlaps with a finder pattern area. */
function overlapsFinder(row, col, size) {
  // Top-left finder + separator: rows 0-8, cols 0-8
  if (row <= 8 && col <= 8) return true;
  // Top-right finder + separator: rows 0-8, cols (size-8) to (size-1)
  if (row <= 8 && col >= size - 8) return true;
  // Bottom-left finder + separator: rows (size-8) to (size-1), cols 0-8
  if (row >= size - 8 && col <= 8) return true;
  return false;
}

/** Place timing patterns (row 6 and column 6). */
function placeTimingPatterns(matrix) {
  const n = matrix.length;
  for (let i = 8; i < n - 8; i++) {
    const val = (i % 2 === 0) ? DARK : LIGHT;
    if (matrix[6][i] === UNSET) matrix[6][i] = val; // horizontal
    if (matrix[i][6] === UNSET) matrix[i][6] = val; // vertical
  }
}

/** Reserve format information areas (set to LIGHT temporarily). */
function reserveFormatAreas(matrix) {
  const n = matrix.length;
  // Around top-left finder: row 8 (cols 0-8) and col 8 (rows 0-8)
  for (let i = 0; i <= 8; i++) {
    if (matrix[8][i] === UNSET) matrix[8][i] = LIGHT;
    if (matrix[i][8] === UNSET) matrix[i][8] = LIGHT;
  }
  // Top-right: row 8 (cols n-8 to n-1)
  for (let i = n - 8; i < n; i++) {
    if (matrix[8][i] === UNSET) matrix[8][i] = LIGHT;
  }
  // Bottom-left: col 8 (rows n-7 to n-1)
  for (let i = n - 7; i < n; i++) {
    if (matrix[i][8] === UNSET) matrix[i][8] = LIGHT;
  }
  // Dark module (always dark) at (n-8, 8)
  matrix[n - 8][8] = DARK;
}

// ---------------------------------------------------------------------------
// Data placement
// ---------------------------------------------------------------------------

function placeDataBits(matrix, messageBits) {
  const n = matrix.length;
  let bitIdx = 0;
  // Data is placed in 2-column strips, right to left, alternating up/down
  // Skip column 6 (timing pattern)
  let col = n - 1;
  while (col >= 0) {
    if (col === 6) { col--; continue; } // skip timing column

    // Determine direction: right-to-left pairs
    const colPair = [col, col - 1];
    // Upward or downward?
    // The first strip (rightmost) goes upward, then alternating
    const stripIndex = (col <= 6) ? (6 - col) : (n - 1 - col);
    // Actually, simpler: determine based on which strip we're in
    // Strips from right: n-1..n-2, n-3..n-4, ... skipping col 6
    // Even strip index (0,2,4,...) goes upward, odd goes downward
    // Let's compute strip number from right
    let effectiveCol = col;
    if (col < 6) effectiveCol = col + 1; // adjust for skipped col 6
    const stripNum = Math.floor((n - 1 - effectiveCol) / 2);
    const goingUp = (stripNum % 2 === 0);

    const rows = goingUp
      ? Array.from({length: n}, (_, i) => n - 1 - i)
      : Array.from({length: n}, (_, i) => i);

    for (const row of rows) {
      for (const c of colPair) {
        if (c < 0 || c >= n) continue;
        if (matrix[row][c] !== UNSET) continue; // already placed (finder, timing, etc.)
        if (bitIdx < messageBits.length) {
          matrix[row][c] = messageBits[bitIdx] ? DARK : LIGHT;
        } else {
          matrix[row][c] = LIGHT; // remainder bits
        }
        bitIdx++;
      }
    }

    col -= 2;
  }
}

// ---------------------------------------------------------------------------
// Masking
// ---------------------------------------------------------------------------

const MASK_FUNCTIONS = [
  (r, c) => (r + c) % 2 === 0,                        // 000
  (r, c) => r % 2 === 0,                               // 001
  (r, c) => c % 3 === 0,                               // 010
  (r, c) => (r + c) % 3 === 0,                         // 011
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0, // 100
  (r, c) => ((r * c) % 2 + (r * c) % 3) === 0,        // 101
  (r, c) => ((r * c) % 2 + (r * c) % 3) % 2 === 0,    // 110
  (r, c) => ((r + c) % 2 + (r * c) % 3) % 2 === 0,    // 111
];

/** Determine which cells are "function" patterns (not data). */
function buildFunctionMask(size, version) {
  const mask = [];
  for (let r = 0; r < size; r++) {
    mask.push(new Uint8Array(size));
  }
  // Finder patterns + separators
  // Top-left: rows 0-8, cols 0-8
  for (let r = 0; r <= 8; r++) {
    for (let c = 0; c <= 8; c++) {
      if (r < size && c < size) mask[r][c] = 1;
    }
  }
  // Top-right: rows 0-8, cols (size-8) to (size-1)
  for (let r = 0; r <= 8; r++) {
    for (let c = size - 8; c < size; c++) {
      mask[r][c] = 1;
    }
  }
  // Bottom-left: rows (size-8) to (size-1), cols 0-8
  for (let r = size - 8; r < size; r++) {
    for (let c = 0; c <= 8; c++) {
      mask[r][c] = 1;
    }
  }
  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    mask[6][i] = 1;
    mask[i][6] = 1;
  }
  // Alignment patterns
  const info = VERSION_INFO[version];
  if (info.alignPositions) {
    const ap = info.alignPositions;
    for (const ar of ap) {
      for (const ac of ap) {
        if (!overlapsFinder(ar, ac, size)) {
          for (let r = ar - 2; r <= ar + 2; r++) {
            for (let c = ac - 2; c <= ac + 2; c++) {
              mask[r][c] = 1;
            }
          }
        }
      }
    }
  }
  // Version info areas (versions >= 7 only, not applicable here)
  return mask;
}

function applyMask(matrix, maskIdx, funcMask) {
  const n = matrix.length;
  const fn = MASK_FUNCTIONS[maskIdx];
  const masked = matrix.map(row => new Int8Array(row));
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (funcMask[r][c]) continue; // don't mask function patterns
      if (fn(r, c)) {
        masked[r][c] = masked[r][c] === DARK ? LIGHT : DARK;
      }
    }
  }
  return masked;
}

// ---------------------------------------------------------------------------
// Penalty scoring for mask evaluation
// ---------------------------------------------------------------------------

function computePenalty(matrix) {
  const n = matrix.length;
  let penalty = 0;

  // Rule 1: runs of 5+ same-color modules in a row/column
  for (let r = 0; r < n; r++) {
    let runLen = 1;
    for (let c = 1; c < n; c++) {
      if (matrix[r][c] === matrix[r][c - 1]) {
        runLen++;
      } else {
        if (runLen >= 5) penalty += runLen - 2;
        runLen = 1;
      }
    }
    if (runLen >= 5) penalty += runLen - 2;
  }
  for (let c = 0; c < n; c++) {
    let runLen = 1;
    for (let r = 1; r < n; r++) {
      if (matrix[r][c] === matrix[r - 1][c]) {
        runLen++;
      } else {
        if (runLen >= 5) penalty += runLen - 2;
        runLen = 1;
      }
    }
    if (runLen >= 5) penalty += runLen - 2;
  }

  // Rule 2: 2x2 blocks of same color
  for (let r = 0; r < n - 1; r++) {
    for (let c = 0; c < n - 1; c++) {
      const v = matrix[r][c];
      if (v === matrix[r][c + 1] && v === matrix[r + 1][c] && v === matrix[r + 1][c + 1]) {
        penalty += 3;
      }
    }
  }

  // Rule 3: finder-like patterns (1011101 0000 or 0000 1011101)
  const pat1 = [1,0,1,1,1,0,1,0,0,0,0];
  const pat2 = [0,0,0,0,1,0,1,1,1,0,1];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c <= n - 11; c++) {
      let match1 = true, match2 = true;
      for (let k = 0; k < 11; k++) {
        if (matrix[r][c + k] !== pat1[k]) match1 = false;
        if (matrix[r][c + k] !== pat2[k]) match2 = false;
      }
      if (match1) penalty += 40;
      if (match2) penalty += 40;
    }
  }
  for (let c = 0; c < n; c++) {
    for (let r = 0; r <= n - 11; r++) {
      let match1 = true, match2 = true;
      for (let k = 0; k < 11; k++) {
        if (matrix[r + k][c] !== pat1[k]) match1 = false;
        if (matrix[r + k][c] !== pat2[k]) match2 = false;
      }
      if (match1) penalty += 40;
      if (match2) penalty += 40;
    }
  }

  // Rule 4: proportion of dark modules
  let darkCount = 0;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (matrix[r][c] === DARK) darkCount++;
    }
  }
  const total = n * n;
  const pct = (darkCount / total) * 100;
  const prev5 = Math.floor(pct / 5) * 5;
  const next5 = prev5 + 5;
  penalty += Math.min(Math.abs(prev5 - 50) / 5, Math.abs(next5 - 50) / 5) * 10;

  return penalty;
}

// ---------------------------------------------------------------------------
// Format information
// ---------------------------------------------------------------------------

// Format info: 5 data bits (EC level + mask pattern) + 10 EC bits, XOR'd with 0x5412
// EC Level L = 01, mask patterns 000-111
// Pre-computed format strings for Level L (EC bits = 01) and all 8 mask patterns
const FORMAT_BITS_L = [
  0x77C4, // L, mask 0
  0x72F3, // L, mask 1
  0x7DAA, // L, mask 2
  0x789D, // L, mask 3
  0x662F, // L, mask 4
  0x6318, // L, mask 5
  0x6C41, // L, mask 6
  0x6976, // L, mask 7
];

function placeFormatInfo(matrix, maskIdx) {
  const n = matrix.length;
  const fmtWord = FORMAT_BITS_L[maskIdx];

  // Format info is a 15-bit value. Per ISO 18004, bit indexing:
  //   bit 0 = LSB (rightmost), bit 14 = MSB (leftmost).
  // Extract into array where formatBits[i] = bit i.
  const formatBits = [];
  for (let i = 0; i < 15; i++) {
    formatBits.push((fmtWord >> i) & 1);
  }

  // --- Copy 1: around top-left finder ---
  // Horizontal strip (row 8): bits 0..7
  //   bit 0 -> (8,0), bit 1 -> (8,1), ..., bit 5 -> (8,5),
  //   [skip col 6], bit 6 -> (8,7), bit 7 -> (8,8)
  const h1 = [[8,0],[8,1],[8,2],[8,3],[8,4],[8,5],[8,7],[8,8]];
  for (let i = 0; i < 8; i++) {
    matrix[h1[i][0]][h1[i][1]] = formatBits[i];
  }

  // Vertical strip (col 8): bits 8..14
  //   bit 8 -> (7,8), [skip row 6], bit 9 -> (5,8), bit 10 -> (4,8),
  //   bit 11 -> (3,8), bit 12 -> (2,8), bit 13 -> (1,8), bit 14 -> (0,8)
  const v1 = [[7,8],[5,8],[4,8],[3,8],[2,8],[1,8],[0,8]];
  for (let i = 0; i < 7; i++) {
    matrix[v1[i][0]][v1[i][1]] = formatBits[8 + i];
  }

  // --- Copy 2 ---
  // Vertical strip (col 8): bits 0..6 placed at rows n-1 down to n-7
  for (let i = 0; i < 7; i++) {
    matrix[n - 1 - i][8] = formatBits[i];
  }
  // Horizontal strip (row 8): bits 7..14 placed at cols n-8 to n-1
  for (let i = 0; i < 8; i++) {
    matrix[8][n - 8 + i] = formatBits[7 + i];
  }
}

// ---------------------------------------------------------------------------
// Version information (for version >= 7 only - not needed for our versions)
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Full QR code generation pipeline
// ---------------------------------------------------------------------------

function generateQR(text) {
  // 1. Determine version
  const utf8 = new TextEncoder().encode(text);
  const version = pickVersion(utf8.length);
  const info = VERSION_INFO[version];
  const size = info.size;

  // 2. Encode data
  const dataBytes = encodeData(text, version);

  // 3. Compute error correction and build final message
  const finalMessage = computeFinalMessage(dataBytes, version);

  // 4. Convert to bit stream
  const messageBits = [];
  for (let i = 0; i < finalMessage.length; i++) {
    for (let b = 7; b >= 0; b--) {
      messageBits.push((finalMessage[i] >> b) & 1);
    }
  }

  // 5. Build matrix with function patterns
  const matrix = createMatrix(size);

  // Finder patterns (three corners)
  placeFinderPattern(matrix, 0, 0);          // top-left
  placeFinderPattern(matrix, 0, size - 7);   // top-right
  placeFinderPattern(matrix, size - 7, 0);   // bottom-left

  // Separators
  placeSeparators(matrix);

  // Alignment patterns: place at every (row, col) pair from alignPositions,
  // skipping any that overlap with finder patterns.
  if (info.alignPositions) {
    const ap = info.alignPositions;
    for (const r of ap) {
      for (const c of ap) {
        if (!overlapsFinder(r, c, size)) {
          placeAlignmentPattern(matrix, r, c);
        }
      }
    }
  }

  // Timing patterns
  placeTimingPatterns(matrix);

  // Reserve format info areas
  reserveFormatAreas(matrix);

  // 6. Place data bits
  placeDataBits(matrix, messageBits);

  // 7. Try all 8 mask patterns and pick best
  const funcMask = buildFunctionMask(size, version);
  let bestMask = 0;
  let bestPenalty = Infinity;
  let bestMatrix = null;

  for (let m = 0; m < 8; m++) {
    const masked = applyMask(matrix, m, funcMask);
    placeFormatInfo(masked, m);
    const pen = computePenalty(masked);
    if (pen < bestPenalty) {
      bestPenalty = pen;
      bestMask = m;
      bestMatrix = masked;
    }
  }

  // Apply best mask and format info
  if (!bestMatrix) {
    bestMatrix = applyMask(matrix, 0, funcMask);
    placeFormatInfo(bestMatrix, 0);
  }

  return bestMatrix;
}

// ---------------------------------------------------------------------------
// Canvas rendering
// ---------------------------------------------------------------------------

/**
 * Render a QR code onto a canvas element.
 * @param {HTMLCanvasElement} canvas - Target canvas element
 * @param {string} text - Text/URL to encode
 * @param {number} size - Desired pixel size of the rendered QR code (width & height)
 */
export function drawQR(canvas, text, size) {
  const matrix = generateQR(text);
  const modules = matrix.length;
  const quietZone = 4; // standard quiet zone = 4 modules
  const totalModules = modules + quietZone * 2;

  canvas.width = size;
  canvas.height = size;

  const ctx = canvas.getContext('2d');
  const moduleSize = size / totalModules;

  // White background (includes quiet zone)
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, size, size);

  // Draw dark modules
  ctx.fillStyle = '#000000';
  for (let r = 0; r < modules; r++) {
    for (let c = 0; c < modules; c++) {
      if (matrix[r][c] === DARK) {
        const x = Math.round((c + quietZone) * moduleSize);
        const y = Math.round((r + quietZone) * moduleSize);
        const w = Math.round((c + quietZone + 1) * moduleSize) - x;
        const h = Math.round((r + quietZone + 1) * moduleSize) - y;
        ctx.fillRect(x, y, w, h);
      }
    }
  }
}
