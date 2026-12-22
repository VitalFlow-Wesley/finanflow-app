import { useEffect, useState } from "react";

// Data sempre em dd/mm/aaaa (o seletor nativo segue o idioma do aparelho e pode mostrar mm/dd/aaaa).
// Guarda/envia o mesmo texto ISO de antes ("2026-12-17").
const show = (iso) => (iso || "").split("-").reverse().join("/");
function toIso(text) {
  const [d, m, y] = text.split("/");
  const date = new Date(Date.UTC(+y, m - 1, +d));
  return text.length === 10 && +y > 1999 && +y < 2101 && date.getUTCDate() === +d && date.getUTCMonth() === m - 1 ? `${y}-${m}-${d}` : "";
}

export default function DateInput({ value, onValue, ...rest }) {
  const [text, setText] = useState(show(value));
  useEffect(() => { if (value && show(value) !== text) setText(show(value)); }, [value]);
  function change({ target }) {
    const n = target.value.replace(/\D/g, "").slice(0, 8);
    const next = [n.slice(0, 2), n.slice(2, 4), n.slice(4)].filter(Boolean).join("/");
    setText(next);
    onValue(toIso(next));
    target.setCustomValidity(next && !toIso(next) ? "Use dd/mm/aaaa, com ano de 2000 a 2100." : "");
  }
  return <input {...rest} type="text" inputMode="numeric" autoComplete="off" placeholder="dd/mm/aaaa" maxLength={10} value={text} onChange={change} />;
}
