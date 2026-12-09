import { describe, expect, it } from 'vitest'

import { dataUriJson, freshIds } from './chain'
import { buildMatch, buildPipeline, pageCountOf, pageWindow, parseDirectoryQuery, serializeDirectoryQuery, totalOf } from './query'
import { mapDirectoryRow } from './rows'

describe('directory query', () => {
  it('parses and clamps the URL, and writes only what differs from the defaults', () => {
    expect(parseDirectoryQuery({})).toEqual({ limit: 25, page: 0, q: '', sort: 'best' })
    const q = parseDirectoryQuery({ limit: '40', page: '999', q: ' trading ', sort: 'old' })
    expect(q).toEqual({ limit: 40, page: 39, q: ' trading ', sort: 'old' })
    expect(parseDirectoryQuery({ limit: '5000', page: '-3', sort: '$where' })).toEqual({ limit: 25, page: 0, q: '', sort: 'best' })
    expect(serializeDirectoryQuery(parseDirectoryQuery({}))).toBe('')
    expect(parseDirectoryQuery(new URLSearchParams(serializeDirectoryQuery(q)))).toEqual(q)
  })

  it('lists only unhidden agents on BNB Chain, in both spellings of the chain id', () => {
    const match = buildMatch('recent') as { $and: Record<string, unknown>[] }
    expect(match.$and).toContainEqual({ erc8004__chainId: { $in: [56, '56'] } })
    expect(match.$and).toContainEqual({ v3k__hidden: { $ne: true } })
    expect(match.$and).toContainEqual({ registrar: { $in: ['AI', 'ai'] } })
  })

  it('browses by index order, and searches without sorting every match', () => {
    const browse = buildPipeline(parseDirectoryQuery({ page: '2', sort: 'new' }), ['name'])
    expect(browse.slice(1)).toEqual([{ $sort: { birthdate: -1 } }, { $skip: 50 }, { $limit: 25 }, { $project: { _id: 0, name: 1 } }])
    const search = buildPipeline(parseDirectoryQuery({ q: 'trading' }), ['name'])
    expect(Object.keys(search[0])).toEqual(['$search'])
    // The scan is capped before the chain filter, so a word common on other chains cannot run to the time limit.
    expect(search[1]).toEqual({ $limit: 2000 })
    expect(Object.keys(search[2])).toEqual(['$match'])
    expect(search.some((stage) => '$sort' in stage)).toBe(false)
    // One letter is not a search.
    expect(Object.keys(buildPipeline(parseDirectoryQuery({ q: 'a' }), ['name'])[0])).toEqual(['$match'])
  })

  it('pages', () => {
    expect(pageCountOf(376_442, 25, 0, 25)).toBe(40)
    expect(pageCountOf(null, 25, 3, 25)).toBe(5)
    expect(pageCountOf(null, 25, 3, 7)).toBe(4)
    // A search is not counted: 11 rows on a first page of 25 are all there is; a full page or a later one is unknown.
    expect([totalOf(null, 25, 0, 11), totalOf(null, 25, 0, 25), totalOf(null, 25, 2, 11), totalOf(90, 25, 0, 25)]).toEqual([11, null, null, 90])
    expect(pageWindow(5, 40)).toEqual([1, 0, 4, 5, 6, 0, 40])
  })
})

describe('directory rows', () => {
  it('maps a record to public fields, and drops an agent wallet equal to the owner', () => {
    const owner = '0xFd7af0200627C3eBfC2DFfC87bCcE0ac53396776'
    const row = mapDirectoryRow({
      avatar: 'ipfs://bafy/cat.png',
      birthdate: '2026-12-08T17:30:36.000Z',
      erc8004__agentId: '422726',
      entityid: 'neotrade-bsc-422726.ai.entity.id',
      erc8004__agentWallet: owner.toLowerCase(),
      name: ' NeoTrade ',
      owner,
    })
    expect(row).toEqual({ agentId: '422726', agentWallet: '', entityId: 'neotrade-bsc-422726.ai.entity.id', formed: '2026-12-08', image: 'https://ipfs.filebase.io/ipfs/bafy/cat.png', name: 'NeoTrade', owner })
    expect(mapDirectoryRow({ erc8004__agentId: 7, image: 'javascript:alert(1)', owner: 'not-an-address', entityid: '<b>x</b>.entity.id' })).toMatchObject({ entityId: '', image: '', name: 'Agent 7', owner: '' })
  })
})

describe('freshIds', () => {
  it('keeps each agent the index does not hold once, newest first', () => {
    expect(freshIds([7n, 9n, 7n, 8n], new Set(['8']))).toEqual(['9', '7'])
    expect(freshIds(Array.from({ length: 30 }, (_, i) => BigInt(i)), new Set())).toHaveLength(20)
  })
})

describe('dataUriJson', () => {
  it('reads base64 and plain JSON data URIs, and nothing else', () => {
    const file = { name: 'Zoë', services: [] }
    const b64 = `data:application/json;base64,${Buffer.from(JSON.stringify(file)).toString('base64')}`
    expect(dataUriJson(b64)).toEqual(file)
    expect(dataUriJson(`data:application/json,${encodeURIComponent(JSON.stringify(file))}`)).toEqual(file)
    expect(dataUriJson('https://example.com/agent.json')).toBeNull()
    expect(dataUriJson('data:application/json;base64,!!!')).toBeNull()
    expect(dataUriJson('data:application/json,[1,2]')).toBeNull()
  })
})
