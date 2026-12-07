#!/usr/bin/env node
// Prints the calldata of ERC-20 approve(spender, amount) for an exact amount in whole tokens (18 decimals, as USDT
// and USDC on BNB Chain), for `baw contract-call preview --inputData`. With --decode, prints what a UniverseNames
// calldata really does (action and arguments), so the API's `summary` is never taken on trust.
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

// UniverseNames actions by selector (SKILL.md step 3), with their argument names and ABI types.
const ACTIONS = {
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
  if (!action) throw new Error(`selector ${data.slice(0, 10)} is not a UniverseNames action: stop`)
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
  return out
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
