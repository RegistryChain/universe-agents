import type { RequestSuccess, ZKPassport } from '@zkpassport/sdk'
import { isAddress } from 'viem'

export const SCOPE = 'openagent-wallet-person-v1'
export const VALIDITY = 7 * 24 * 60 * 60
export type ProofFile = RequestSuccess & { format: 'openagent-passport-proof'; version: 1; wallet: `0x${string}`; domain: string; scope: typeof SCOPE; presentedAt: string }
export type VerifiedProof = { wallet: string; domain: string; scope: string; checkedAt: string; uniqueIdentifier: string }

/** Metadata is only a claim. The SDK must verify it against the proofs and our rebuilt query. */
export function parseProof(value: unknown, domain: string): ProofFile {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Choose an Open Agent passport proof JSON file.')
  const f = value as Partial<ProofFile>
  if (f.format !== 'openagent-passport-proof' || f.version !== 1) throw new Error('Unsupported proof file format.')
  if (f.domain !== domain || f.scope !== SCOPE) throw new Error('This proof belongs to a different domain or scope. Check it on the host where it was presented.')
  if (typeof f.wallet !== 'string' || !isAddress(f.wallet, { strict: false })) throw new Error('The proof file needs a valid wallet binding.')
  if (!Array.isArray(f.proofs) || !f.proofs.length || f.proofs.length > 32 || f.proofs.some((p) => !p || typeof p !== 'object' || typeof p.proof !== 'string' || !p.proof || typeof p.name !== 'string' || typeof p.version !== 'string')) throw new Error('The file has no usable proofs.')
  if (!f.result || typeof f.result !== 'object' || Array.isArray(f.result) || Object.keys(f.result).some((key) => key !== 'bind')) throw new Error('Only a proof with no personal disclosures is accepted here.')
  if (!f.result.bind || Object.keys(f.result.bind).some((key) => key !== 'user_address') || f.result.bind.user_address?.toLowerCase() !== f.wallet.toLowerCase()) throw new Error('The query result does not match the wallet binding.')
  return { format: 'openagent-passport-proof', version: 1, wallet: f.wallet.toLowerCase() as `0x${string}`, domain, scope: SCOPE, presentedAt: typeof f.presentedAt === 'string' ? f.presentedAt : '', proofs: f.proofs, result: f.result }
}

export async function verifyProof(zk: ZKPassport, file: ProofFile): Promise<VerifiedProof> {
  const { query } = zk.createQuery().bind('user_address', file.wallet).done()
  const result = await zk.verify({ proofs: file.proofs, queryResult: file.result, originalQuery: query, scope: SCOPE, validity: VALIDITY, devMode: false, verifierMode: 'local' })
  if (!result.verified || !result.uniqueIdentifier) throw new Error('The proof did not verify. It may be expired, invalid, or bound to another wallet, domain or scope.')
  return { wallet: file.wallet, domain: file.domain, scope: SCOPE, checkedAt: new Date().toISOString(), uniqueIdentifier: result.uniqueIdentifier }
}
