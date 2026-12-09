import { describe, expect, it } from 'vitest'

import { fakeDeps } from './fake'
import { holdsKyc, humanVerified, kycHolders } from './kyc'

const A = '0x00000000000000000000000000000000000000Aa'
const B = '0x00000000000000000000000000000000000000bb'

describe('kycHolders', () => {
  const { client } = fakeDeps({ reads: { balanceOf: ([wallet]) => (String(wallet).endsWith('aa') ? 1n : 0n) } })

  it('names the wallets that hold the token, lowercase, each asked once', async () => {
    expect([...(await kycHolders([A, B, A.toLowerCase(), 'not a wallet', ''], client))]).toEqual([A.toLowerCase()])
    expect((await kycHolders([], client)).size).toBe(0)
  })

  it('a failed read is no token, not an error', async () => {
    const broken = fakeDeps({ reads: {} }).client
    expect((await kycHolders([A], broken)).size).toBe(0)
    expect(await holdsKyc(A, client)).toBe(true)
    expect(await holdsKyc(B, client)).toBe(false)
  })
})

describe('humanVerified', () => {
  it('checks valid unique wallets and accepts only a true binder result', async () => {
    const calls: string[] = []
    const { client } = fakeDeps({ reads: { isVerifiedHuman: ([wallet]) => { calls.push(String(wallet)); return String(wallet) === A.toLowerCase() } } })
    expect([...(await humanVerified([A, B, A.toLowerCase(), 'bad'], client))]).toEqual([A.toLowerCase()])
    expect(calls).toEqual([A.toLowerCase(), B])
    expect((await humanVerified([], client)).size).toBe(0)
  })
  it('treats failed individual and whole-batch reads as no signal', async () => {
    expect((await humanVerified([A], fakeDeps().client)).size).toBe(0)
    const client = fakeDeps().client
    client.multicall = async () => { throw new Error('offline') }
    expect((await humanVerified([A], client)).size).toBe(0)
  })
})
