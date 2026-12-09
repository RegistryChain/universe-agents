import { parseAbi } from 'viem'

/**
 * BNB Chain's own ERC-8183 escrow ("APEX"), BSC mainnet (56). Not our contracts: we only call them.
 * Addresses from bnb-chain/apex-contracts `scripts/addresses.ts`, checked on chain 2026-12-09 (docs/bsc/BINANCE-ESCROW-AND-LIMITS.md).
 */
export const APEX = {
  commerce: '0xEa4DAa3100A767e86FDed867729ae7446476EBA6',
  router: '0x51895229E12F9876011789B04f8698af06cCD6DA',
  policy: '0x9C01845705b3078Aa2e8cfF7520a6376FD766dE5',
} as const

/** IACP.JobStatus, in contract order. */
export const JOB_STATUS = ['Open', 'Funded', 'Submitted', 'Completed', 'Rejected', 'Expired'] as const

export const commerceAbi = parseAbi([
  'function createJobWithToken(address provider, address evaluator, uint256 expiredAt, string description, address hook, address token) returns (uint256 jobId)',
  'function setBudget(uint256 jobId, uint256 amount, bytes optParams)',
  'function fund(uint256 jobId, uint256 expectedBudget, bytes optParams)',
  'function submit(uint256 jobId, bytes32 deliverable, bytes optParams)',
  'function reject(uint256 jobId, bytes32 reason, bytes optParams)',
  'function claimRefund(uint256 jobId)',
  'function getJob(uint256 jobId) view returns ((uint256 id, address client, address provider, address evaluator, string description, uint256 budget, uint256 expiredAt, uint8 status, address hook, uint256 submittedAt, bytes32 deliverable))',
  'function jobPaymentToken(uint256 jobId) view returns (address)',
  'function isPaymentTokenSupported(address token) view returns (bool)',
  'function platformFeeBP() view returns (uint256)',
  'function paused() view returns (bool)',
  'function owner() view returns (address)',
  'function jobCounter() view returns (uint256)',
  'event JobCreated(uint256 indexed jobId, address indexed client, address indexed provider, address evaluator, uint256 expiredAt, address hook)',
])

export const routerAbi = parseAbi([
  'function paused() view returns (bool)',
  'function registerJob(uint256 jobId, address policy)',
  'function settle(uint256 jobId, bytes evidence)',
  'function jobPolicy(uint256 jobId) view returns (address)',
])

export const policyAbi = parseAbi([
  'function disputed(uint256 jobId) view returns (bool)',
  'function dispute(uint256 jobId)',
  'function check(uint256 jobId, bytes evidence) view returns (uint8 verdict, bytes32 reason)',
  'function disputeWindow() view returns (uint64)',
])
