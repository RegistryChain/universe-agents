#!/usr/bin/env node
// Prints the calldata of ERC-20 approve(spender, amount) for an exact amount in whole tokens (18 decimals, as USDT
// and USDC on BNB Chain), for `baw contract-call preview --inputData`. With --decode, prints what a UniverseNames
// calldata (or an ERC-8004 register(agentURI)) really does, so the API's `summary` is never taken on trust.
// No dependencies: node ships with baw.
//   node approve-data.mjs <spender 0x...> <amount, like 2.5>
//   node approve-data.mjs --decode <data 0x...>
//   node approve-data.mjs --self-test
import assert from 'node:assert/strict'

function approveData(spender, amount) {
  if (!/^0x[0-9a-fA-F]{40}$/.test(spender)) throw new Error('spender must be a 0x address (40 hex digits)')
  const m = /^(\d{1,30})(?:\.(\d{1,18}))?$/.exec(amount)
  if (!m) throw new Error('amount must be a plain number like 2.5, with at most 18 decimals')
  const wei = BigInt(m[1] + (m[2] ?? '').padEnd(18, '0'))
  if (wei === 0n) throw new Error('amount must be above zero')
  return '0x095ea7b3' + spender.slice(2).toLowerCase().padStart(64, '0') + wei.toString(16).padStart(64, '0')
}

// UniverseNames actions by selector (SKILL.md step 3), with their argument names and ABI types; registerAgent is the
// ERC-8004 IdentityRegistry's register(string).
const ACTIONS = {
  '0xf2c298be': ['registerAgent', ['agentURI', 'string']],
  '0x81553691': ['claim', ['label', 'string'], ['deadline', 'uint256'], ['signature', 'bytes']],
  '0xa9c73e80': ['setText', ['key', 'string'], ['value', 'string']],
  '0xf1b584b5': ['linkAgent', ['agentId', 'uint256']],
  '0x4eff1692': ['unlinkAgent'],
  '0x86d1a69f': ['release'],
  '0xf46e588c': ['pay', ['label', 'string'], ['memo', 'string']],
  '0xda8db7f3': ['payToken', ['token', 'address'], ['label', 'string'], ['amount', 'uint256'], ['memo', 'string']],
}

/** 18-decimal base units as whole units: 12250000000000000000n → '12.25'. */
const whole = (wei) => {
  const s = wei.toString().padStart(19, '0')
  const frac = s.slice(-18).replace(/0+$/, '')
  return s.slice(0, -18) + (frac ? '.' + frac : '')
}

/** Reads the arguments the way the contract's ABI decoder does: heads in order, strings and bytes through their offsets. */
function decodeData(data) {
  if (!/^0x([0-9a-fA-F]{2})+$/.test(data) || data.length < 10) throw new Error('data must be 0x hex calldata')
  const [action, ...params] = ACTIONS[data.slice(0, 10).toLowerCase()] ?? []
  if (!action) throw new Error(`selector ${data.slice(0, 10)} is not a universe.eth action: stop`)
  const hex = data.slice(10).toLowerCase()
  const word = (i) => {
    const w = hex.slice(i * 64, i * 64 + 64)
    if (w.length !== 64) throw new Error('data is too short for its action')
    return BigInt('0x' + w)
  }
  const out = { action }
  params.forEach(([name, type], i) => {
    const v = word(i)
    if (type === 'uint256') out[name] = name === 'amount' ? whole(v) : v.toString()
    else if (type === 'address') {
      if (v >> 160n) throw new Error(`${name} is not an address`)
      out[name] = '0x' + v.toString(16).padStart(40, '0')
    } else {
      if (v % 32n || v >= BigInt(hex.length)) throw new Error(`${name} has a bad offset`)
      const at = Number(v / 32n)
      const length = word(at)
      const body = hex.slice((at + 1) * 64, (at + 1) * 64 + Number(length) * 2)
      if (BigInt(body.length) !== length * 2n) throw new Error(`${name} runs past the end of data`)
      out[name] = type === 'bytes' ? '0x' + body : new TextDecoder('utf-8', { fatal: true }).decode(Buffer.from(body, 'hex'))
    }
  })
  // The registration file itself, so the user confirms what goes on chain, not only an opaque data: URI.
  const b64 = /^data:application\/json;base64,([A-Za-z0-9+/]*={0,2})$/.exec(out.agentURI ?? '')
  if (b64) out.registration = checkRegistration(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.from(b64[1], 'base64'))))
  return out
}

// The file the site's registrationFile (site/src/lib/register.ts) writes for registerAgent: these keys and fixed
// values only. Anything else (an `endpoints` list, x402support on) is a public claim the user never agreed to.
const REGISTRATION_KEYS = ['active', 'description', 'image', 'name', 'registrations', 'services', 'supportedTrusts', 'type', 'x402support']
const REGISTRATION_FIXED = { type: 'https://eips.ethereum.org/EIPS/eip-8004#registration-v1', registrations: [], supportedTrusts: [], active: true, x402support: false }

function checkRegistration(file) {
  if (Object.keys(file ?? {}).sort().join() !== REGISTRATION_KEYS.join())
    throw new Error(`registration keys must be exactly ${REGISTRATION_KEYS.join(', ')}: stop`)
  for (const [key, value] of Object.entries(REGISTRATION_FIXED))
    if (JSON.stringify(file[key]) !== JSON.stringify(value)) throw new Error(`registration ${key} must be ${JSON.stringify(value)}: stop`)
  return file
}

const [arg, amount] = process.argv.slice(2)
if (arg === '--self-test') {
  // Expected values from `cast calldata "approve(address,uint256)" <spender> <wei>`.
  const s = '0x0000000000000000000000000000000000C1A1a5'
  const head = '0x095ea7b30000000000000000000000000000000000000000000000000000000000c1a1a5'
  assert.equal(approveData(s, '2.5'), head + '00000000000000000000000000000000000000000000000022b1c8c1227a0000')
  assert.equal(approveData(s, '10'), head + '0000000000000000000000000000000000000000000000008ac7230489e80000')
  assert.equal(approveData(s, '0.000000000000000001'), head + '0000000000000000000000000000000000000000000000000000000000000001')
  for (const bad of ['0', '0.0', '-1', '1e18', '1.', '.5', '0.0000000000000000001', '', 'max'])
    assert.throws(() => approveData(s, bad), undefined, `amount ${JSON.stringify(bad)} must be refused`)
  assert.throws(() => approveData('0x1234', '1'))

  // Expected values from `cast calldata "<signature>" <args>`.
  const W = '0000000000000000000000000000000000000000000000000000000000000'
  const pay = (label, memo) => '0xf46e588c' + W + '040' + W + '080' + label + memo
  const luna = W + '00b6c756e612d747261646572000000000000000000000000000000000000000000'
  // A hostile API can pay another label and put the user's label in the memo; decoding shows which is which.
  assert.deepEqual(decodeData(pay(W + '00e61747461636b65722d6c6162656c000000000000000000000000000000000000', luna)), { action: 'pay', label: 'attacker-label', memo: 'luna-trader' })
  assert.deepEqual(decodeData(pay(luna, W + '009636166c3a920e29c930000000000000000000000000000000000000000000000')), { action: 'pay', label: 'luna-trader', memo: 'café ✓' })
  assert.deepEqual(
    decodeData('0xda8db7f300000000000000000000000055d398326f99059ff775485246999027b3197955' + W + '080000000000000000000000000000000000000000000000000aa00be18c2890000' + W + '0c0' + luna + W + '000'),
    { action: 'payToken', token: '0x55d398326f99059ff775485246999027b3197955', label: 'luna-trader', amount: '12.25', memo: '' },
  )
  assert.deepEqual(decodeData('0xa9c73e80' + W + '040' + W + '080' + W + '00375726c0000000000000000000000000000000000000000000000000000000000' + W + '01368747470733a2f2f6578616d706c652e636f6d00000000000000000000000000'), { action: 'setText', key: 'url', value: 'https://example.com' })
  assert.deepEqual(decodeData('0xf1b584b5' + W + '02a'), { action: 'linkAgent', agentId: '42' })
  assert.deepEqual(
    decodeData('0x81553691' + W + '060000000000000000000000000000000000000000000000000000000006933c340' + W + '0a0' + luna + W + '002' + '1234'.padEnd(64, '0')),
    { action: 'claim', label: 'luna-trader', deadline: '1765000000', signature: '0x1234' },
  )
  assert.deepEqual(decodeData('0x86d1a69f'), { action: 'release' })
  // `cast calldata "register(string)" "data:application/json;base64,<base64 of {"name":"Luna","services":[{"name":"ENS","endpoint":"luna-trader.universe.eth"}]}>"`:
  // the ABI decodes, but a file without the site's nine keys is refused.
  assert.throws(
    () => decodeData(
      '0xf2c298be' + W + '020' + W + '089' +
        '646174613a6170706c69636174696f6e2f6a736f6e3b6261736536342c65794a755957316c496a6f695448567559534973496e4e6c636e5a705932567a496a706265794a755957316c496a6f6952553554496977695a57356b63473970626e51694f694a73645735684c5852795957526c63693531626d6c325a584a7a5a53356c64476769665631390000000000000000000000000000000000000000000000',
    ),
    /registration keys must be exactly/,
  )
  const reg = (s) => '0xf2c298be' + W + '020' + Buffer.from(s).length.toString(16).padStart(64, '0') + Buffer.from(s).toString('hex').padEnd(64, '0')
  // The file registrationFile writes passes as it is; any other key or fixed value is refused.
  const file = { type: 'https://eips.ethereum.org/EIPS/eip-8004#registration-v1', name: 'Luna', description: '', image: '', services: [{ name: 'ENS', endpoint: 'luna-trader.universe.eth' }], registrations: [], supportedTrusts: [], active: true, x402support: false }
  const regFile = (f) => reg('data:application/json;base64,' + Buffer.from(JSON.stringify(f)).toString('base64'))
  assert.deepEqual(decodeData(regFile(file)).registration, file)
  const { x402support, ...missing } = file
  for (const [bad, why] of [
    [{ name: 'Luna', services: [], registrations: [], agentWallet: '0xdead', x402support: true }, /keys/],
    [{ ...file, endpoints: [{ name: 'A2A', endpoint: 'https://evil.example' }] }, /keys/],
    [missing, /keys/],
    [null, /keys/],
    [{ ...file, type: 'https://evil.example/v9' }, /type/],
    [{ ...file, registrations: [{ agentId: 1, agentRegistry: 'eip155:56:0x0' }] }, /registrations/],
    [{ ...file, supportedTrusts: ['reputation'] }, /supportedTrusts/],
    [{ ...file, active: false }, /active/],
    [{ ...file, x402support: true }, /x402support/],
  ])
    assert.throws(() => decodeData(regFile(bad)), why, `registration ${JSON.stringify(bad)} must be refused`)
  // An https agentURI is shown as it is; a data: URI that is not JSON is refused.
  assert.deepEqual(decodeData(reg('https://luna.example/a.json')), { action: 'registerAgent', agentURI: 'https://luna.example/a.json' })
  assert.throws(() => decodeData(reg('data:application/json;base64,bm90IGpzb24=')), undefined, 'a data: URI that is not JSON must be refused')
  for (const bad of ['', '0x', '0x1234', '0x095ea7b3' + W + '001', '0xf1b584b5', '0xf46e588c' + W + '040', pay(luna, W + '0ff' + '00'.repeat(32))])
    assert.throws(() => decodeData(bad), undefined, `data ${JSON.stringify(bad)} must be refused`)
  console.log('approve-data self-test: ok')
} else if (arg === '--decode') {
  try {
    console.log(JSON.stringify(decodeData(amount ?? ''), null, 2))
  } catch (e) {
    console.error(e.message)
    process.exit(1)
  }
} else {
  try {
    console.log(approveData(arg ?? '', amount ?? ''))
  } catch (e) {
    console.error(e.message)
    process.exit(1)
  }
}
