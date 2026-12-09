import { describe, it, expect, vi } from 'vitest'
import type { ZKPassport } from '@zkpassport/sdk'
import { parseProof, verifyProof, SCOPE, VALIDITY } from './proof'
const wallet = '0x1111111111111111111111111111111111111111'
const domain = 'openagent.ing'
const fixture = { format: 'openagent-passport-proof', version: 1, wallet, domain, scope: SCOPE, presentedAt: '2026-12-09', proofs: [{ proof: 'not-a-real-proof', name: 'bind', version: '1.0.0' }], result: { bind: { user_address: wallet } } }
describe('portable passport proofs', () => {
  it('rejects another wallet, domain, scope, disclosures, and malformed files before verification', () => {
    for (const input of [null, [], {}, { ...fixture, domain: 'attacker.example' }, { ...fixture, scope: 'login' }, { ...fixture, wallet: '0x2222222222222222222222222222222222222222' }, { ...fixture, proofs: [] }, { ...fixture, result: { firstname: { disclose: { result: 'Alice' } } } }]) expect(() => parseProof(input, domain)).toThrow()
  })
  it('rebuilds the empty wallet-bound query, forces local verification and rejects a forged verified flag', async () => {
    const query = { bind: { user_address: wallet } }
    const bind = vi.fn(() => ({ done: () => ({ query }) }))
    const verify = vi.fn().mockResolvedValue({ verified: false })
    const zk = { createQuery: () => ({ bind }), verify } as unknown as ZKPassport
    const file = parseProof({ ...fixture, verified: true, uniqueIdentifier: 'forged' }, domain)
    await expect(verifyProof(zk, file)).rejects.toThrow(/did not verify/)
    expect(bind).toHaveBeenCalledWith('user_address', wallet)
    expect(verify).toHaveBeenCalledWith({ proofs: fixture.proofs, originalQuery: query, queryResult: fixture.result, scope: SCOPE, validity: VALIDITY, devMode: false, verifierMode: 'local' })
    verify.mockResolvedValue({ verified: true, uniqueIdentifier: 'sdk-identifier' })
    expect(await verifyProof(zk, file)).toMatchObject({ wallet, domain, scope: SCOPE, uniqueIdentifier: 'sdk-identifier' })
  })
})
