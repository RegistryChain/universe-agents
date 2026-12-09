/** A preflight only: the contract checks ownership and the Agent ID again when the transaction executes. */
export function linkBlocker({ account, owner, agentWallet, held, agentId = '' }: { account: string; owner: string; agentWallet: string; held: string; agentId?: string }): string | null {
  const wallet = account.toLowerCase()
  if (!wallet || (wallet !== owner.toLowerCase() && (!agentWallet || wallet !== agentWallet.toLowerCase()))) return `This wallet does not control agent${agentId ? ` #${agentId}` : ''}. Connect its owner, ${owner}, or its agent wallet.`
  if (!held.trim()) return "This wallet controls the agent but holds no Agent ID. An Agent ID lives on an Agentic Wallet (Binance app: Wallet, the Agent ID banner). The two wallets must each agree, so this cannot be one transaction: make your Agentic Wallet this agent's owner or agent wallet, then link from it with the transaction below."
  return null
}
