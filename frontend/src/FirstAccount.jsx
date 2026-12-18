import { useState } from "react";
import { Landmark } from "lucide-react";
import "./first-account.css";
import NewAccountForm, { EMPTY_ACCOUNT_FORM } from "./NewAccountForm.jsx";
import { bankName } from "./banks.js";

// Onboarding: primeira conta, logo depois do cadastro e do tour. A conta criada nasce como principal (servidor).
export default function FirstAccount({ api, spaceId, reload, setMessage, onLogout }) {
  const [form, setForm] = useState(EMPTY_ACCOUNT_FORM);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    const name = bankName(form.bankCode);
    if (!name) return setError("Escolha o banco da conta.");
    setError("");
    const balance = form.balance === "" ? 0 : Number(form.balance);
    if (!Number.isFinite(balance)) return setMessage("Informe um saldo inicial válido.");
    setBusy(true);
    try {
      await api(`/api/spaces/${spaceId}/accounts`, { method: "POST", body: JSON.stringify({ name, balance, kind: form.kind || "corrente", bankCode: form.bankCode || "" }) });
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
      <section className="first-account-card" role="dialog" aria-modal="true" aria-label="Criar sua primeira conta">
        <span className="first-account-icon"><Landmark size={28} aria-hidden="true" /></span>
        <h2>Crie sua primeira conta</h2>
        <p>Escolha o seu banco, como Nubank ou Inter. Ela será sua conta principal: a padrão ao lançar. Se tiver mais de uma, você escolhe a principal depois em Contas.</p>
        <NewAccountForm form={form} setForm={setForm} busy={busy} onSubmit={submit} submitLabel="Criar conta e entrar" error={error} />
        {onLogout && <button type="button" className="first-account-logout" onClick={onLogout}>Sair</button>}
      </section>
    </div>
  );
}
