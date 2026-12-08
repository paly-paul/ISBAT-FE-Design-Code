// Inline validation message under a form field — the same red `.field-err`
// line the rest of the app writes by hand, which scrollToFirstError() looks
// for. Renders nothing when there is no message.
export function FieldError({ msg }: { msg?: string | null }) {
  if (!msg) return null
  return <p className="field-err" role="alert" style={{ color: 'var(--red)', fontSize: 12, marginTop: 4 }}>{msg}</p>
}
