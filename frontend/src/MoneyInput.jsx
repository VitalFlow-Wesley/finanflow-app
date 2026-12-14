import { useLayoutEffect, useRef, useState } from "react";
import { MAX_MONEY } from "./app-shared.js";
import { applyTyping, decimalToParts, formatMasked } from "./money-mask.js";

// Campo de dinheiro "de banco": os dígitos entram pelos centavos (1 → R$ 0,01, 12140 → R$ 121,40).
// Guarda/envia o MESMO valor decimal de antes ("121.40"), então nada muda no banco.
//  - controlado: value + onValue(decimal)   - solto (formulário): name + defaultValue (vai um campo oculto)
export default function MoneyInput({ value, defaultValue, onValue, name, allowNegative = false, max = MAX_MONEY, placeholder = "R$ 0,00", readOnly, ...rest }) {
  const controlled = value !== undefined;
  const [inner, setInner] = useState(defaultValue ?? "");
  const current = controlled ? value : inner;
  const { digits, negative } = decimalToParts(current);
  const text = formatMasked(digits, negative);
  const ref = useRef(null);
  // Sempre com o cursor no fim: a digitação é só pela direita.
  useLayoutEffect(() => { const el = ref.current; if (el && document.activeElement === el) el.setSelectionRange(el.value.length, el.value.length); }, [text]);
  function change(event) {
    if (readOnly) return;
    const next = applyTyping(event.target.value, { allowNegative, max });
    if (!controlled) setInner(next.decimal);
    onValue?.(next.decimal);
  }
  const caretToEnd = (event) => { const el = event.currentTarget; window.setTimeout(() => el.setSelectionRange(el.value.length, el.value.length), 0); };
  return <>
    <input {...rest} ref={ref} type="text" inputMode="numeric" autoComplete="off" data-money-input value={text} placeholder={placeholder} readOnly={readOnly} onChange={change} onFocus={caretToEnd} onClick={caretToEnd} />
    {name && <input type="hidden" name={name} value={current === "" || current == null ? "" : String(current)} />}
  </>;
}
