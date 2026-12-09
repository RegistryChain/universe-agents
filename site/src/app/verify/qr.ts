/**
 * Local byte-mode QR encoder for passport request links. Version 20-L, mask 0,
 * up to 858 UTF-8 bytes. No request URL goes to a QR image service.
 * Pattern placement adapted from node-qrcode (MIT), Ryan Day / Kazuhiko Arase.
 * See qr.LICENSE.txt. Fixed version/block layout avoids shipping a general QR library.
 */
export function qrMatrix(value: string): boolean[][] {
  const bytes = new TextEncoder().encode(value)
  if (bytes.length > 858) throw new Error('Request link is too long for the QR. Open the request link on your phone instead.')
  const bits: number[] = []
  const put = (value: number, count: number) => { for (let i = count - 1; i >= 0; i--) bits.push((value >>> i) & 1) }
  put(4, 4); put(bytes.length, 16)
  for (const byte of bytes) put(byte, 8)
  put(0, Math.min(4, 861 * 8 - bits.length))
  while (bits.length % 8) bits.push(0)
  const data: number[] = []
  for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((n, bit) => (n << 1) | bit, 0))
  for (let i = 0; data.length < 861; i++) data.push(i % 2 ? 0x11 : 0xec)
  const multiply = (a: number, b: number) => {
    let product = 0
    while (b) {
      if (b & 1) product ^= a
      b >>>= 1; a <<= 1
      if (a & 0x100) a ^= 0x11d
    }
    return product
  }
  let generator = [1]
  let root = 1
  for (let i = 0; i < 28; i++) {
    const next = Array<number>(generator.length + 1).fill(0)
    for (let j = 0; j < generator.length; j++) { next[j] ^= generator[j]; next[j + 1] ^= multiply(generator[j], root) }
    generator = next; root = multiply(root, 2)
  }
  const blocks: number[][] = [], corrections: number[][] = []
  let offset = 0
  for (let b = 0; b < 8; b++) {
    const length = b < 3 ? 107 : 108
    const block = data.slice(offset, offset + length); offset += length
    const remainder = [...block, ...Array<number>(28).fill(0)]
    for (let i = 0; i < length; i++) {
      const factor = remainder[i]
      for (let j = 0; j < generator.length; j++) remainder[i + j] ^= multiply(generator[j], factor)
    }
    blocks.push(block); corrections.push(remainder.slice(length))
  }
  const words: number[] = []
  for (let i = 0; i < 108; i++) for (const block of blocks) if (i < block.length) words.push(block[i])
  for (let i = 0; i < 28; i++) for (const correction of corrections) words.push(correction[i])
  const size = 97
  const matrix = Array.from({ length: size }, () => Array<boolean>(size).fill(false))
  const reserved = Array.from({ length: size }, () => Array<boolean>(size).fill(false))
  const set = (row: number, col: number, bit: number | boolean) => { matrix[row][col] = !!bit; reserved[row][col] = true }
  for (const [row, col] of [[0, 0], [0, size - 7], [size - 7, 0]]) {
    for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) {
      if (row + r < 0 || row + r >= size || col + c < 0 || col + c >= size) continue
      set(row + r, col + c, (r >= 0 && r <= 6 && (c === 0 || c === 6)) || (c >= 0 && c <= 6 && (r === 0 || r === 6)) || (r >= 2 && r <= 4 && c >= 2 && c <= 4))
    }
  }
  for (let i = 8; i < size - 8; i++) { set(i, 6, i % 2 === 0); set(6, i, i % 2 === 0) }
  const centers = [6, 34, 62, 90]
  for (const row of centers) for (const col of centers) {
    if ((row === 6 && (col === 6 || col === 90)) || (row === 90 && col === 6)) continue
    for (let r = -2; r <= 2; r++) for (let c = -2; c <= 2; c++) set(row + r, col + c, Math.abs(r) === 2 || Math.abs(c) === 2 || (r === 0 && c === 0))
  }
  const bch = (data: number, polynomial: number) => {
    let remainder = data
    while (remainder && Math.clz32(remainder) <= Math.clz32(polynomial)) remainder ^= polynomial << (Math.clz32(polynomial) - Math.clz32(remainder))
    return data | remainder
  }
  const version = bch(20 << 12, 0x1f25)
  for (let i = 0; i < 18; i++) { const row = Math.floor(i / 3), col = i % 3 + size - 11; set(row, col, (version >>> i) & 1); set(col, row, (version >>> i) & 1) }
  const format = bch(8 << 10, 0x537) ^ 0x5412
  for (let i = 0; i < 15; i++) {
    const bit = (format >>> i) & 1
    set(i < 6 ? i : i < 8 ? i + 1 : size - 15 + i, 8, bit)
    set(8, i < 8 ? size - i - 1 : i === 8 ? 7 : 14 - i, bit)
  }
  set(size - 8, 8, true)
  let cursor = 0, row = size - 1, direction = -1
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col--
    while (true) {
      for (let c = 0; c < 2; c++) if (!reserved[row][col - c]) {
        const bit = ((words[cursor >>> 3] ?? 0) >>> (7 - cursor % 8)) & 1
        matrix[row][col - c] = !!(bit ^ ((row + col - c) % 2 === 0 ? 1 : 0)); cursor++
      }
      row += direction
      if (row < 0 || row >= size) { row -= direction; direction = -direction; break }
    }
  }
  return matrix
}
