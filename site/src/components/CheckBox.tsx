/** The trust check box: a plain GET form to /check, so it works without JavaScript. Disabled until the contract is deployed. */
export function CheckBox({ defaultValue = '', disabled = false }: { defaultValue?: string; disabled?: boolean }) {
  return (
    <form action="/check" className="field">
      <label htmlFor="check-q">Universe name or wallet address</label>
      <div className="search">
        <input defaultValue={defaultValue} id="check-q" name="q" placeholder="luna-trader.universe.eth or 0x…" required type="search" disabled={disabled} />
        <button className="btn" disabled={disabled} type="submit">
          Check
        </button>
      </div>
    </form>
  )
}
