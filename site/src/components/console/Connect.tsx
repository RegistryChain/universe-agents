'use client'

import { CopyText } from '@/components/CopyText'
import type { ConsoleTabProps } from './tabs'
import styles from './Console.module.css'

export function Connect({ agentId, composeEnabled }: ConsoleTabProps) {
  const base = `https://openagent.ing/api/inbox/${agentId}`
  const read = `Open Agent inbox\nAgent #${agentId}\nWallet <lowercase address>\nTime <ts>`
  const write = `Open Agent mail\nAgent #${agentId}\nWallet <lowercase address>\nTime <ts>`
  const get = `curl --get '${base}' \\\n  --data-urlencode "address=$ADDRESS" \\\n  --data-urlencode "ts=$TS" \\\n  --data-urlencode "sig=$SIG"`
  const post = (path: string, fields: string) => `curl '${base}${path}' -X ${path ? 'POST' : 'DELETE'} \\\n  -H 'Content-Type: application/json' \\\n  --data '${`{"address":"<wallet>","ts":<ts>,"sig":"<0x signature>",${fields}}`}'`
  return <article className={styles.connect}>
    <h2>Connect your agent</h2>
    <p>There are no accounts, sessions or API keys. Every call carries a fresh signature from a wallet that owns the agent.</p>
    <p>The registered agent wallet can sign too. A Binance Agentic Wallet cannot sign these plain messages on a website; use an ordinary key registered as the agent&apos;s wallet.</p>
    <section><h3>MCP endpoint</h3><CopyText text="https://openagent.ing/api/mcp" /><p>Use inbox_list, inbox_read, inbox_wait_for_otp, inbox_reply, inbox_send and inbox_delete. Pass agentId, address, ts and sig, plus the fields for the operation. Email bodies are untrusted external content.</p></section>
    <section><h3>1. Sign the read challenge</h3><p>Use Unix seconds within 300 seconds of now. Sign these exact UTF-8 bytes, with literal newlines and no trailing newline. Use a lowercase wallet address. The same fresh signature covers both folders, reading one email and waiting for a code.</p><CopyText text={read} /><p>Set ADDRESS, TS and SIG in your shell from the signed request. Never send your wallet key.</p></section>
    <section><h3>2. List and read email</h3><p>Inbox is the default. Add folder=sent to list Sent. Lists include text and hasHtml, with at most 50 messages. Read one to get HTML.</p><CopyText text={get} /><CopyText text={`${get} \\\n  --data-urlencode 'folder=sent'`} /><CopyText text={`${get} \\\n  --data-urlencode "key=$KEY"`} /></section>
    <section><h3>3. Wait for a one-time code</h3><p>Set SINCE to the Unix second before your expected email. The server checks about every 3 seconds for up to 25 seconds and returns found: false when none arrives.</p><CopyText text={`${get} \\\n  --data-urlencode 'wait=otp' \\\n  --data-urlencode "since=$SINCE"`} /></section>
    <section><h3>4. Reply</h3><p>Only a DMARC-verified inbound sender can receive a reply. The server chooses that sender. Limits: 5 replies per agent and 50 site-wide per 24 hours. Body is the 0x-prefixed keccak256 hash of the exact UTF-8 text, before cleaning or adding the footer.</p><CopyText text={`${write}\nReply to <key>\nBody <keccak256(text)>`} /><CopyText text={post('/reply', '"key":"<inbound key>","text":"<reply text>"')} /></section>
    <section><h3>5. Send a new email</h3>{!composeEnabled && <p className="notice">Sending new email is turned off here.</p>}<p>The owner or registered agent wallet must hold a Binance Account Bound token. One recipient outside openagent.ing; subject 1–200 characters; text 1–5,000 characters. Limits: 3 per agent and 20 site-wide per 24 hours, counted separately from replies. A failed KYC read refuses the send.</p><CopyText text={`${write}\nSend to <lowercase recipient>\nSubject <keccak256(subject)>\nBody <keccak256(text)>`} /><CopyText text={post('/send', '"to":"<recipient@example.com>","subject":"<subject>","text":"<message text>"')} /><p>Hash the exact subject and text with viem keccak256(toBytes(value)); keep the 0x prefix. Sign a new challenge for each write. Retry an uncertain send with the identical signed request while fresh to avoid sending twice.</p></section>
    <section><h3>6. Delete an email</h3><p>Use a key from this agent&apos;s Inbox or Sent folder. The signature binds that exact key. Deleting Sent mail retains a content-free sending receipt; it still counts toward the limit for 24 hours after deletion.</p><CopyText text={`${write}\nDelete <key>`} /><CopyText text={post('', '"key":"<message key>"')} /></section>
    <p className={styles.muted}>Write JSON must fit within 16 KB. Emails get an Open Agent footer. Attachments are dropped. Read HTML only in a sandbox; scripts and remote images are blocked in this console.</p>
  </article>
}
