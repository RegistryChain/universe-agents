import { beforeEach, expect, it, vi } from 'vitest'
vi.mock('@/lib/find/safeFetch', async () => ({ abortable: (promise: Promise<unknown>) => promise, boundedText: (await import('@/lib/inboxStore')).boundedText, checkUrl: vi.fn(async (url: string) => { if (!url.startsWith('https://') || url.includes('private')) throw new Error('private'); return new URL(url) }) }))
vi.mock('@/lib/find/store', () => ({ readBlob:vi.fn(),writeBlob:vi.fn() }))
import { readBlob, writeBlob } from '@/lib/find/store'
import { checkUrl } from '@/lib/find/safeFetch'
import { checkEndpoint, demand, requestEndpoint, verifyEndpoint, type Check } from './check'
import { payOptions } from './tokens'
import type { PaidEndpoint } from './types'
const rawOption = {network:'eip155:8453',asset:'0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',amount:'10000',payTo:'0x1111111111111111111111111111111111111111',scheme:'exact'}
const body = JSON.stringify({x402Version:2,accepts:[rawOption]})
const fetchMock = vi.fn()
beforeEach(() => { vi.clearAllMocks(); vi.stubGlobal('fetch',fetchMock); vi.mocked(readBlob).mockResolvedValue(null) })
it('reads base64 v2 headers and v1 bodies, falling back from a malformed header', async () => {
  expect((await demand(Buffer.from(body).toString('base64'),'')).options).toHaveLength(1)
  expect((await demand(null,JSON.stringify({accepts:[{...rawOption,amount:undefined,maxAmountRequired:'1234',network:'base'}]}))).options[0].amountRaw).toBe('1234')
  expect((await demand('!!!',body)).options).toHaveLength(1)
})
it('reports verified, changed, unreadable, no-payment-asked and down', async () => {
  const listed = await payOptions([rawOption])
  fetchMock.mockResolvedValueOnce(new Response(body,{status:402}))
  expect((await verifyEndpoint('https://public.example','GET',listed)).verification.status).toBe('verified')
  fetchMock.mockResolvedValueOnce(new Response(body.replace('10000','20000'),{status:402}))
  expect((await verifyEndpoint('https://public.example','GET',listed)).verification).toMatchObject({status:'changed',options:[{amountRaw:'20000'}]})
  fetchMock.mockResolvedValueOnce(new Response('nonsense',{status:402})); expect((await verifyEndpoint('https://public.example','GET')).verification.status).toBe('changed')
  fetchMock.mockResolvedValueOnce(new Response('{}')); expect((await verifyEndpoint('https://public.example','GET')).verification.status).toBe('no-payment-asked')
  fetchMock.mockResolvedValueOnce(new Response('bad',{status:500})); expect((await verifyEndpoint('https://public.example','GET')).verification.status).toBe('down')
  fetchMock.mockRejectedValueOnce(new Error('network')); expect((await verifyEndpoint('https://public.example','GET')).verification.status).toBe('down')
  fetchMock.mockResolvedValueOnce(new Response(body,{status:402})); expect((await verifyEndpoint('https://public.example','POST')).verification).toMatchObject({status:'verified',note:'valid x402 demand'})
  expect(fetchMock.mock.calls.at(-1)?.[1]).toMatchObject({method:'POST',body:'{}',credentials:'omit',redirect:'manual'})
  expect(fetchMock.mock.calls.at(-1)?.[1].headers).not.toHaveProperty('payment-signature'); expect(fetchMock.mock.calls.at(-1)?.[1].headers).not.toHaveProperty('mcp-protocol-version')
})
it('rechecks every redirect and refuses a private redirect and a third redirect', async () => {
  fetchMock.mockResolvedValueOnce(new Response('',{status:302,headers:{location:'https://private.example'}}))
  await expect(requestEndpoint('https://public.example','GET',AbortSignal.timeout(8000))).rejects.toThrow('private')
  expect(fetchMock).toHaveBeenCalledTimes(1); expect(checkUrl).toHaveBeenCalledTimes(2)
  fetchMock.mockImplementation(async () => new Response('',{status:302,headers:{location:'/again'}}))
  await expect(requestEndpoint('https://public.example','GET',AbortSignal.timeout(8000))).rejects.toThrow('too many')
})
it('reuses recent checks, reconciles a new listing and keeps only twenty history rows', async () => {
  const endpoint = {id:'a'.repeat(64),url:'https://public.example',method:'GET',options:await payOptions([rawOption])} as PaidEndpoint
  const last = {url:endpoint.url,method:'GET',raw:null,verification:{status:'verified' as const,checkedAt:new Date().toISOString(),latencyMs:4,options:endpoint.options}}
  const old: Check = {v:1,last,history:Array.from({length:20},()=>({at:'2026-01-01',status:'down',ms:1}))}
  vi.mocked(readBlob).mockResolvedValue(old)
  expect(await checkEndpoint(endpoint)).toEqual(last); expect(fetchMock).not.toHaveBeenCalled()
  expect((await checkEndpoint({...endpoint,options:await payOptions([{...rawOption,amount:'20000'}])})).verification.status).toBe('changed')
  old.last.verification.checkedAt = '2026-01-01'; fetchMock.mockResolvedValueOnce(new Response(body,{status:402}))
  await checkEndpoint(endpoint,120_000)
  const saved = vi.mocked(writeBlob).mock.calls[0][1] as Check
  expect(saved.history).toHaveLength(20); expect(saved.last.raw).toBeNull(); expect(saved.history[0].status).toBe('verified')
})
it('caps response bytes while still accepting a valid demand header', async () => {
  fetchMock.mockResolvedValueOnce(new Response('x'.repeat(262145),{status:402,headers:{'payment-required':Buffer.from(body).toString('base64')}}))
  expect((await verifyEndpoint('https://public.example','GET')).verification.status).toBe('verified')
})

it.each([[119_999, false], [120_000, true], [3_600_000, true]])('Check now reuses a stored check aged %s ms only below two minutes', async (age, asksAgain) => {
  const now = Date.now(); vi.spyOn(Date, 'now').mockReturnValue(now)
  try {
    const endpoint = { id: 'b'.repeat(64), url: 'https://public.example', method: 'GET', options: [] } as unknown as PaidEndpoint
    vi.mocked(readBlob).mockResolvedValue({ v: 1, last: { url: endpoint.url, method: 'GET', verification: { status: 'down', checkedAt: new Date(now - age).toISOString() } }, history: [] })
    fetchMock.mockResolvedValue(new Response('{}'))
    await checkEndpoint(endpoint, 120_000)
    expect(fetchMock).toHaveBeenCalledTimes(asksAgain ? 1 : 0)
    expect(writeBlob).toHaveBeenCalledTimes(asksAgain ? 1 : 0)
  } finally { vi.restoreAllMocks() }
})
