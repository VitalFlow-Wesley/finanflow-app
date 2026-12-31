import "./contas-modelo.css";
import { useMemo, useState } from "react";
import { ChevronDown, Search, Vault, Wallet } from "lucide-react";
import { BANKS, bankLogoUrl, bankName } from "./banks.js";

const fold = (text) => String(text || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// Logo real do banco; sem banco (ou se a imagem falhar), a bolinha colorida com a inicial.
// Carteira e cofre têm símbolo próprio (lugar).
export function BankMark({ code, name, color, lugar = "banco", className = "multi-account-icon" }) {
  const [failed, setFailed] = useState(false);
  const url = failed ? "" : bankLogoUrl(code);
  if (lugar !== "banco") {
    const Icone = lugar === "cofre" ? Vault : Wallet;
    return <span className={`${className} is-dinheiro`} data-lugar={lugar} aria-hidden="true" style={{ "--dot": color || "#0F1B4D" }}><Icone /></span>;
  }
  return (
    <span className={`${className}${url ? " has-logo" : ""}`} aria-hidden="true" style={url ? undefined : { "--dot": color }}>
      {url ? <img src={url} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} /> : String(name || "?").trim().charAt(0).toUpperCase()}
    </span>
  );
}

// Lista com busca (logo + nome). Vazio = "Sem banco": a conta fica com a bolinha da inicial.
export default function BankPicker({ value, onChange, name, required = false }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const shown = useMemo(() => BANKS.filter(([code, label]) => !query || fold(label).includes(fold(query)) || code.startsWith(query.trim())), [query]);
  const choose = (code) => { onChange(code); setOpen(false); setQuery(""); };
  return (
    <div className="bank-picker">
      <span className="bank-picker-label">{required ? "Banco" : "Banco (opcional)"}</span>
      <button type="button" className="bank-picker-btn" aria-expanded={open} aria-haspopup="listbox" onClick={() => setOpen((current) => !current)}>
        <BankMark code={value} name={bankName(value) || name || "Conta"} color="#0F1B4D" className="bank-mark" />
        <span>{bankName(value) || (required ? "Escolher banco" : "Sem banco (bolinha com a inicial)")}</span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {open && (
        <div className="bank-picker-panel">
          <label className="bank-search"><Search size={16} aria-hidden="true" /><input type="search" value={query} placeholder="Buscar banco" aria-label="Buscar banco" onChange={(event) => setQuery(event.target.value)} autoFocus /></label>
          <ul role="listbox" aria-label="Bancos">
            {!required && <li><button type="button" role="option" aria-selected={!value} onClick={() => choose("")}><span className="bank-mark bank-none" aria-hidden="true">—</span><span>Sem banco</span></button></li>}
            {shown.map(([code, label]) => (
              <li key={code}><button type="button" role="option" aria-selected={value === code} onClick={() => choose(code)}><BankMark code={code} name={label} className="bank-mark" /><span>{label}</span></button></li>
            ))}
            {shown.length === 0 && <li className="bank-empty">Nenhum banco encontrado. A conta fica com a bolinha da inicial.</li>}
          </ul>
        </div>
      )}
    </div>
  );
}
