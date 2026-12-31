import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import LogoOficial from "./LogoOficial.jsx";
import "./first-account.css";
import BotaoAcao from "./BotaoAcao.jsx";
import NewAccountForm, { EMPTY_ACCOUNT_FORM } from "./NewAccountForm.jsx";
import { bankName } from "./banks.js";
import { ehDinheiro, nomeDoLugar } from "./carteira.js";

// Onboarding: primeira conta, logo depois do cadastro e do tour. A conta criada nasce como principal (servidor).
export default function FirstAccount({ api, spaceId, reload, setMessage, onLogout }) {
  const [form, setForm] = useState(EMPTY_ACCOUNT_FORM);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    const name = ehDinheiro(form) ? nomeDoLugar(form) : bankName(form.bankCode);
    if (!name) return setError("Escolha o banco da conta.");
    setError("");
    const balance = form.balance === "" ? 0 : Number(form.balance);
    if (!Number.isFinite(balance)) return setMessage("Informe um saldo inicial válido.");
    setBusy(true);
    try {
      await api(`/api/spaces/${spaceId}/accounts`, { method: "POST", body: JSON.stringify({ name, balance, kind: form.kind || "corrente", icon: form.icon || "", bankCode: form.bankCode || "" }) });
      await reload();
      setMessage(`Conta ${name} criada e definida como principal.`);
    } catch (failure) {
      setError(failure.message);
      setMessage(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="first-account-overlay" role="presentation">
      <section className="first-account-card nova-conta-card" role="dialog" aria-modal="true" aria-label="Criar sua primeira conta">
        <LogoOficial />
        <h2>Crie sua primeira conta</h2>
        <p className="first-account-sub">Escolha onde fica o dinheiro. Ela nasce como principal.</p>
        <NewAccountForm form={form} setForm={setForm} busy={busy} onSubmit={submit} submitLabel="Criar conta" hideSwitch plain error={error} />
        <p className="first-account-seguro"><ShieldCheck size={16} aria-hidden="true" /> Seus dados estão seguros</p>
        {onLogout && <BotaoAcao className="first-account-logout" fazendo="Saindo..." fazer={async () => { const erro = await onLogout(); if (erro) throw Error(erro); }} onErro={setError}>Sair</BotaoAcao>}
      </section>
    </div>
  );
}
