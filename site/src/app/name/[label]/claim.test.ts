import { describe, expect, it } from 'vitest'

import { claimBlocker } from './claim'

describe('claimBlocker', () => {
  it('lets only the wallet that holds the name claim its page', () => {
    expect(claimBlocker('luna', 'luna')).toBeNull()
    expect(claimBlocker('', 'luna')).toContain('does not hold luna.ai')
    expect(claimBlocker('sol', 'luna')).toContain('holds sol.ai, not luna.ai')
  })
})
