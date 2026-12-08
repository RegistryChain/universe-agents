/**
 * The ways an ordinary wallet connects, each giving an EIP-1193 provider: every browser wallet the page finds
 * (EIP-6963) and Coinbase Smart Wallet only (passkey, no mobile-app pairing). No WalletConnect: this site shows no QR or
 * pairing code, so an Agentic Wallet can never be linked to it (an Agent ID Hackathon rule). The SDK loads only when picked.
 */

export type Provider = {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>
  on?(event: string, listener: (...args: never[]) => void): void
  removeListener?(event: string, listener: (...args: never[]) => void): void
  disconnect?(): Promise<void> | void
}

export type Connector = {
  /** `injected:<rdns>` or `coinbase`; remembered to reconnect after a reload. */
  id: string
  name: string
  icon?: string
  hint: string
  /** The provider, without asking the user anything. */
  provider(): Promise<Provider>
}

const APP = { name: 'Universe Agents' }

type Announced = { info: { rdns: string; name: string; icon: string }; provider: Provider }

/** Browser wallets announced over EIP-6963, plus `window.ethereum` when none announces itself. */
export function discoverInjected(onChange: (found: Connector[]) => void): () => void {
  if (typeof window === 'undefined') {
    return () => {}
  }
  const found = new Map<string, Connector>()
  const publish = () => onChange([...found.values()])
  const onAnnounce = (event: Event) => {
    const { info, provider } = (event as CustomEvent<Announced>).detail
    found.set(info.rdns, {
      id: `injected:${info.rdns}`,
      name: info.name,
      icon: info.icon,
      hint: 'Browser wallet',
      provider: async () => provider,
    })
    publish()
  }
  window.addEventListener('eip6963:announceProvider', onAnnounce)
  window.dispatchEvent(new Event('eip6963:requestProvider'))
  const legacy = (window as { ethereum?: Provider }).ethereum
  const timer = window.setTimeout(() => {
    if (!found.size && legacy) {
      found.set('injected', { id: 'injected:legacy', name: 'Browser wallet', hint: 'Installed extension', provider: async () => legacy })
      publish()
    }
  }, 300)
  return () => {
    window.removeEventListener('eip6963:announceProvider', onAnnounce)
    window.clearTimeout(timer)
  }
}

let coinbase: Provider | undefined

export const coinbaseConnector: Connector = {
  id: 'coinbase',
  name: 'Coinbase Smart Wallet',
  hint: 'Passkey smart wallet; no extension needed',
  async provider() {
    if (!coinbase) {
      const { createCoinbaseWalletSDK } = await import('@coinbase/wallet-sdk')
      coinbase = createCoinbaseWalletSDK({
        appName: APP.name,
        appChainIds: [56],
        preference: { options: 'smartWalletOnly' },
      }).getProvider() as unknown as Provider
    }
    return coinbase
  },
}
