import { parseAbi } from 'viem'

/** Exports universeNamesAbi (UniverseNames, docs/bsc/SPEC.md; keep in sync with the contract), agentIdAbi (balanceOf only) and identityAbi (ERC-8004 ownerOf, getAgentWallet, tokenURI). */
export const universeNamesAbi = parseAbi([
  'function AGENT_ID() view returns (address)',
  'function IDENTITY() view returns (address)',
  'function SIGNER() view returns (address)',
  'function names() view returns (uint256)',
  'function checkIns() view returns (uint256)',
  'function payments() view returns (uint256)',
  'function labelOf(address) view returns (string)',
  'function holderOf(bytes32) view returns (address)',
  'function text(address, string) view returns (string)',
  'function checkedIn(address) view returns (bool)',
  'function isHolder(address) view returns (bool)',
  'function validLabel(string) pure returns (bool)',
  'function permitDigest(address holder, string label, uint256 deadline) view returns (bytes32)',
  'function resolve(string label) view returns (address holder, bool verified, uint256 agentId, bool agentLinked)',
  'function check(address wallet) view returns (bool holder, string label, bool agentLinked, uint256 agentId, bool agentStillControlled, bool checkedIn)',
  'function claim(string label, uint256 deadline, bytes signature)',
  'function release()',
  'function setText(string key, string value)',
  'function linkAgent(uint256 agentId)',
  'function unlinkAgent()',
  'function pay(string label, string memo) payable',
  'function payToken(address token, string label, uint256 amount, string memo)',
  'event CheckedIn(address indexed wallet, bool holder)',
  'event NameClaimed(address indexed holder, bytes32 indexed labelhash, string label)',
  'event NameReleased(address indexed holder, bytes32 indexed labelhash, string label)',
  'event TextChanged(address indexed holder, string indexed indexedKey, string key, string value)',
  'event AgentLinked(address indexed holder, uint256 indexed agentId)',
  'event AgentUnlinked(address indexed holder, uint256 indexed agentId)',
  'event Paid(address indexed from, address indexed to, bytes32 indexed labelhash, uint256 amount, string memo, bool fromHolder)',
  'event PaidToken(address indexed from, address indexed to, bytes32 indexed labelhash, address token, uint256 amount, string memo, bool fromHolder)',
])

/** Agent ID (non-transferable ERC-721): we only ever call balanceOf. */
export const agentIdAbi = parseAbi(['function balanceOf(address owner) view returns (uint256)'])

export const identityAbi = parseAbi([
  'function ownerOf(uint256 agentId) view returns (address)',
  'function getAgentWallet(uint256 agentId) view returns (address)',
  'function tokenURI(uint256 agentId) view returns (string)',
])
