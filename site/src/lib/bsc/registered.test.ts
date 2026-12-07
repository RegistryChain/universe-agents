import { encodeAbiParameters, encodeEventTopics, TransactionReceiptNotFoundError, type Hex, type Log } from 'viem'
import { describe, expect, it } from 'vitest'

import { identityRegistryAbi } from '@/lib/register'

import { IDENTITY } from './config'
import { registered } from './registered'

const hash = `0x${'ab'.repeat(32)}` as Hex
const owner = '0x1111111111111111111111111111111111111111'
const minted = (address: string, agentId: bigint) =>
  ({
    address,
    topics: encodeEventTopics({ abi: identityRegistryAbi, eventName: 'Registered', args: { agentId, owner } }),
    data: encodeAbiParameters([{ type: 'string' }], ['data:application/json;base64,e30=']),
  }) as unknown as Log

const run = (tx: string, receipt: () => Promise<{ logs: Log[] }>) =>
  registered(new URLSearchParams({ tx }), { getTransactionReceipt: receipt } as unknown as Parameters<typeof registered>[1])

describe('registered', () => {
  it("reads agentId and owner from the IdentityRegistry's Registered event, skipping look-alikes from other contracts", async () => {
    const logs = [minted('0x2222222222222222222222222222222222222222', 1n), minted(IDENTITY.toLowerCase(), 777n)]
    expect(await run(hash, async () => ({ logs }))).toEqual({ agentId: '777', owner })
  })

  it.each([
    ['0x1234', async () => ({ logs: [] }), 400, /tx must be a transaction hash/],
    [`0x${'zz'.repeat(32)}`, async () => ({ logs: [] }), 400, /tx must be a transaction hash/],
    [hash, async () => ({ logs: [minted('0x2222222222222222222222222222222222222222', 1n)] }), 404, /registered no ERC-8004 agent/],
    [
      hash,
      async () => {
        throw new TransactionReceiptNotFoundError({ hash })
      },
      404,
      /no such transaction/,
    ],
  ] as const)('refuses %s', async (tx, receipt, status, message) => {
    await expect(run(tx, receipt)).rejects.toMatchObject({ status, message: expect.stringMatching(message) })
  })

  it('passes an RPC failure on (the route answers 502)', async () => {
    await expect(run(hash, async () => Promise.reject(new Error('timeout')))).rejects.toThrow('timeout')
  })
})
