import { Landmark, Vault, Wallet } from "lucide-react";
import { LUGARES, ehDinheiro, lugarDe, mudarLugar } from "./carteira.js";
import "./nova-conta.css";

const OPCOES = [["banco", "Banco", Landmark], ["carteira", LUGARES.carteira, Wallet], ["cofre", LUGARES.cofre, Vault]];

// Onde o dinheiro fica: banco, carteira ou cofre. Fora do banco, só pede um nome (opcional). Usado ao criar e ao editar conta.
export default function OndeFica({ form, setForm }) {
  const lugar = lugarDe(form);
  return (
    <>
      <div className="onde-fica" role="group" aria-label="Onde fica o dinheiro">
        {OPCOES.map(([valor, rotulo, Icone]) => <button type="button" key={valor} aria-pressed={lugar === valor} onClick={() => setForm(mudarLugar(form, valor))}><Icone size={24} aria-hidden="true" />{rotulo}</button>)}
      </div>
      {ehDinheiro(form) && <label>Nome (opcional)<input value={form.name} maxLength={40} autoComplete="off" placeholder={`Ex.: ${LUGARES[lugar]} da empresa`} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>}
    </>
  );
}
