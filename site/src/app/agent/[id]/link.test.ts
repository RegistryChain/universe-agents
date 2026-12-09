import { it, expect } from 'vitest'
import { linkBlocker } from './link'
const owner = '0x00000000000000000000000000000000000000aA'
const agentWallet = '0x00000000000000000000000000000000000000bB'
const base = { owner, agentWallet, held: 'luna', agentId: '137' }
it('blocks a wallet that does not control the corporation, even if it holds an Agent ID', () => {
  expect(linkBlocker({ ...base, account: '0x00000000000000000000000000000000000000cc' })).toBe(`This wallet does not control agent #137. Connect its owner, ${owner}, or its agent wallet.`)
  expect(linkBlocker({ ...base, account: '', agentWallet: '' })).toMatch(/does not control/)
})
it('explains the two-wallet hand-off when a controlling wallet has no Agent ID', () => {
  expect(linkBlocker({ ...base, account: owner, held: '' })).toMatch(/two wallets must each agree/)
  expect(linkBlocker({ ...base, account: agentWallet, held: ' ' })).toMatch(/holds no Agent ID/)
})
it('allows the owner or agent wallet with a name, ignoring address case', () => {
  expect(linkBlocker({ ...base, account: owner.toLowerCase() })).toBeNull()
  expect(linkBlocker({ ...base, account: agentWallet.toLowerCase() })).toBeNull()
  expect(linkBlocker({ ...base, account: owner, agentWallet: '' })).toBeNull()
})
