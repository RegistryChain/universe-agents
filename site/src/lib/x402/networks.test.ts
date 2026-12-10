import {expect,it} from 'vitest'
import {networkName} from './networks'
it.each([
 ['11142220','Celo Sepolia Testnet'],['1187947933','SKALE Base'],['130','Unichain'],['1329','Sei Network'],['143','Monad'],['146','Sonic Mainnet'],['1776','Injective'],['1868','Soneium'],['196','X Layer Mainnet'],['24101','Incentiv Mainnet'],['42220','Celo Mainnet'],['42793','Etherlink Mainnet'],['4326','MegaETH Mainnet'],['4663','Robinhood Chain'],['46630','Robinhood Chain Testnet'],['480','World Chain'],['50','XDC Network'],['5042','Arc'],['5042002','Arc Network Testnet'],['57073','Ink'],['8217','Kaia Mainnet'],['999','Wanchain Testnet'],
])('names registry chain %s', (id,name)=>expect(networkName(`eip155:${id}`)).toBe(name))
it('keeps unverified IDs and already named networks intact',()=>{
 expect(networkName('eip155:999999999')).toBe('eip155:999999999')
 expect(networkName('BNB Chain')).toBe('BNB Chain');expect(networkName('base')).toBe('Base')
})
