import { createHash } from 'node:crypto'
import { it, expect } from 'vitest'
import { qrMatrix } from './qr'
// Independent reference vectors: node-qrcode 1.5.3, byte mode, version 20-L, mask 0.
it.each([
  ['hello', '5589a986ff4c583367790699f4accd3b040074c878b7e118e8f5fd42f5edaa38'],
  ['x'.repeat(600), 'a36d5f24080db8d902c958cb0678b695f4f56ec090a74c3cdd0149275b0a7ac0'],
  ['ü'.repeat(429), 'c65efb0e12a58d42cee3126b2e009483da0b03f64f2125eefcc21651acaa6897'],
])('encodes a scannable byte-mode QR matching the reference', (text, digest) => {
  const matrix = qrMatrix(text)
  expect(matrix).toHaveLength(97)
  expect(createHash('sha256').update(Uint8Array.from(matrix.flat().map(Number))).digest('hex')).toBe(digest)
})
it('refuses overflow instead of rendering a broken code', () => expect(() => qrMatrix('ü'.repeat(430))).toThrow(/too long/))
