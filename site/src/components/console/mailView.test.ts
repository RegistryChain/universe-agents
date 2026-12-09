import { describe, expect, it } from 'vitest'
import { emailToMessage } from '@/lib/inbox'
import { filterMail, mailDocument, parseMail } from './mailView'
const mail = { ...emailToMessage({ from: 'Ada <ada@example.com>', to: '42@openagent.ing', subject: 'Verification', text: 'The code is 123456' }), at: '2026-12-09T12:34:56.000Z', key: '20261209T123456000Z-12345678.json', hasHtml: true }
describe('mail client helpers', () => {
  it('preserves hasHtml on list items without HTML and bounds parsed bodies', () => {
    expect(parseMail(mail)).toMatchObject({ hasHtml: true, text: 'The code is 123456' })
    expect(parseMail(mail).html).toBeUndefined()
    expect(() => parseMail({ ...mail, key: '../7/' + mail.key })).toThrow()
    expect(() => parseMail({ ...mail, at: 'invalid' })).toThrow()
  })
  it('filters loaded email by sender name, address, subject and body', () => {
    const parsed = parseMail(mail)
    for (const term of [' ADA ', 'ada@example.com', 'VERIFICATION', '123456']) expect(filterMail([parsed], term)).toEqual([parsed])
    expect(filterMail([parsed], 'unknown')).toEqual([])
  })
  it('places restrictive CSP first in the head before any external HTML', () => {
    const html = '<script>bad()</script><img src="https://tracker.example"><style>@import "https://evil.example";</style>'
    const doc = mailDocument(html)
    expect(doc).toContain('<head><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:">')
    expect(doc).toContain('<base target="_blank">')
    expect(doc.indexOf('Content-Security-Policy')).toBeLessThan(doc.indexOf(html))
    expect(doc).not.toContain("script-src 'unsafe-inline'")
  })
})
