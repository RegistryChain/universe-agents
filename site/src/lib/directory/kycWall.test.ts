import { describe, expect, it } from 'vitest'
import { pickKycWall } from '@/components/wow/kycWall.pick'

const owner = `0x${'a'.repeat(40)}`
const wallet = `0x${'b'.repeat(40)}`
const record = (id: number, extra: Record<string, unknown> = {}) => ({ erc8004__agentId: String(id), name: `Real name ${id}`, image: `https://images.example/${id}.png`, owner, ...extra })

describe('pickKycWall', () => {
  it('deduplicates pictures and keeps at most two agents per owner, ignoring address case', () => {
    const pool = [record(1), record(2, { image: 'https://images.example/1.png#copy', owner: wallet }), record(3, { owner: owner.toUpperCase().replace('0X', '0x') }), record(4)]
    expect(pickKycWall(pool, new Set([owner, wallet])).map((a) => a.id)).toEqual(['1', '3'])
  })

  it('qualifies by owner OR agent wallet, and excludes wallets without the token', () => {
    expect(pickKycWall([record(1), record(2, { erc8004__agentWallet: wallet })], new Set([wallet])).map((a) => a.id)).toEqual(['2'])
    expect(pickKycWall([record(1)], new Set())).toEqual([])
  })

  it('accepts only valid HTTPS pictures and a supplied name', () => {
    const invalid = ['http://images.example/a.png', 'data:image/png;base64,abc', 'https://', 'https://user:pass@images.example/a.png']
    const pool = invalid.map((image, id) => record(id, { image }))
    pool.push(record(8, { name: ' ' }), record(9, { name: 'NULL' }), record(10, { name: undefined }), record(11))
    expect(pickKycWall(pool, new Set([owner])).map((a) => a.id)).toEqual(['11'])
  })

  it('deduplicates agent ids and enforces the 400 cap even if a larger cap is requested', () => {
    const pool = Array.from({ length: 450 }, (_, id) => record(id, { owner: `0x${id.toString(16).padStart(40, '0')}` }))
    const holders = new Set(pool.map((r) => r.owner))
    expect(pickKycWall(pool, holders, 1000)).toHaveLength(400)
    expect(pickKycWall(pool, holders, 0)).toEqual([])
    expect(pickKycWall([record(1), record(1, { image: 'https://images.example/other.png' })], new Set([owner]))).toHaveLength(1)
  })
})
