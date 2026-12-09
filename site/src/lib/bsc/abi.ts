import { parseAbi } from 'viem'

/** Exports universeNamesAbi (UniverseNames, contracts/src/UniverseNames.sol; keep in sync), agentIdAbi (the Agent ID registry reads and its Registered event) and identityAbi (ERC-8004 ownerOf, getAgentWallet, tokenURI). */
export const universeNamesAbi = parseAbi([
  'function AGENT_ID() view returns (address)',
  'function IDENTITY() view returns (address)',
  'function USDT() view returns (address)',
  'function USDC() view returns (address)',
  'function names() view returns (uint256)',
  'function checkIns() view returns (uint256)',
  'function payments() view returns (uint256)',
  'function claimed(address) view returns (bool)',
  'function checkedIn(address) view returns (bool)',
  'function text(address, string) view returns (string)',
  'function isHolder(address) view returns (bool)',
  'function resolve(string handle) view returns (address holder, bool verified, uint256 agentId, bool agentLinked)',
  'function check(address wallet) view returns (bool holder, string handle, bool claimed, bool agentLinked, uint256 agentId, bool agentStillControlled, bool checkedIn)',
  'function claim()',
  'function setText(string key, string value)',
  'function linkAgent(uint256 agentId)',
  'function unlinkAgent()',
  'function pay(string handle, string memo) payable',
  'function payToken(address token, string handle, uint256 amount, string memo)',
  'event CheckedIn(address indexed wallet, bool holder)',
  'event NameClaimed(address indexed holder, bytes32 indexed labelhash, string label)',
  'event TextChanged(address indexed holder, string indexed indexedKey, string key, string value)',
  'event AgentLinked(address indexed holder, uint256 indexed agentId)',
  'event AgentUnlinked(address indexed holder, uint256 indexed agentId)',
  'event Paid(address indexed from, address indexed to, bytes32 indexed labelhash, uint256 amount, string memo, bool fromHolder)',
  'event PaidToken(address indexed from, address indexed to, bytes32 indexed labelhash, address token, uint256 amount, string memo, bool fromHolder)',
])

/** Agent ID registry (SPACE ID, non-transferable ERC-721). Handles are lowercase a-z0-9 without `.ai`; "" / zero address when none. */
export const agentIdAbi = parseAbi([
  'function balanceOf(address owner) view returns (uint256)',
  'function handleOf(address wallet) view returns (string)',
  'function ownerOfHandle(string handle) view returns (address)',
  'event Registered(bytes32 indexed labelhash, address indexed owner, string handle)',
])

export const identityAbi = parseAbi([
  'function ownerOf(uint256 agentId) view returns (address)',
  'function getAgentWallet(uint256 agentId) view returns (address)',
  'function tokenURI(uint256 agentId) view returns (string)',
  'event Transfer(address indexed from, address indexed to, uint256 indexed tokenId)',
])

/** Third-party xHuman verification signal; no identity data is returned. */
export const humanBinderAbi = parseAbi(['function isVerifiedHuman(address wallet) view returns (bool)'])
