import "./carregando.css";
// Esqueletos e spinner feitos à mão. Formas soltas (sem caixa dentro de caixa); só o contêiner agrupa.
const B = ({ w, h = 14, r = 8, c = "" }) => <i className={`cg-b ${c}`} style={{ width: w, height: h, borderRadius: r }} aria-hidden="true" />;
const Pessoa = ({ k }) => <div className="cg-pessoa" key={k} aria-hidden="true"><B w={44} h={44} r={22} /><span><B w="58%" /><B w="36%" h={10} /></span><B w={54} h={22} r={11} /></div>;
export function Spinner({ rotulo = "Carregando…", mostra = true }) {
  return <span className="cg-spin-wrap" role="status" aria-live="polite"><span className="cg-spin" aria-hidden="true" /><span className={mostra ? "cg-spin-txt" : "cg-sr"}>{rotulo}</span></span>;
}
const Raiz = ({ rotulo, children, classe = "" }) => <div className={`cg-raiz ${classe}`} role="status" aria-busy="true" aria-live="polite"><span className="cg-sr">{rotulo}</span>{children}</div>;
const Recentes = ({ n = 3 }) => <div className="cg-lista" aria-hidden="true">{Array.from({ length: n }, (_, i) => <div className="cg-linha" key={i}><B w={40} h={40} r={20} /><span><B w="55%" /><B w="30%" h={10} /></span><B w={64} /></div>)}</div>;
export function EsqueletoInicio({ rotulo = "Carregando o início…" }) {
  return <Raiz rotulo={rotulo}><div className="cg-topo" aria-hidden="true"><B w={110} h={28} /><B w={38} h={38} r={19} /></div><div className="cg-saldo" aria-hidden="true"><B w="38%" h={12} c="cg-claro" /><B w="62%" h={34} r={10} c="cg-claro" /><B w="46%" h={12} c="cg-claro" /></div><div className="cg-atalhos" aria-hidden="true">{[0, 1, 2, 3].map((i) => <span key={i}><B w={52} h={52} r={26} /><B w={46} h={10} /></span>)}</div><B w="40%" h={16} /><Recentes /></Raiz>;
}
export const EsqueletoLancamentos = ({ rotulo = "Carregando lançamentos…" }) => <Raiz rotulo={rotulo}><div className="cg-topo" aria-hidden="true"><B w="46%" h={26} /><B w={96} h={36} r={18} /></div><div className="cg-saldo cg-curto" aria-hidden="true"><B w="40%" h={12} c="cg-claro" /><B w="56%" h={28} r={10} c="cg-claro" /></div><Recentes n={5} /></Raiz>;
export const EsqueletoContas = ({ rotulo = "Carregando contas…" }) => <Raiz rotulo={rotulo}><div className="cg-saldo cg-curto" aria-hidden="true"><B w="36%" h={12} c="cg-claro" /><B w="52%" h={28} r={10} c="cg-claro" /></div>{[0, 1, 2].map((i) => <div className="cg-linha cg-conta" key={i} aria-hidden="true"><B w={56} h={56} r={28} /><span><B w="48%" h={16} /><B w="30%" h={11} /></span><B w={80} h={18} /></div>)}</Raiz>;
export const EsqueletoPessoas = ({ n = 5, rotulo = "Carregando pessoas…" }) => <Raiz rotulo={rotulo}><div className="cg-lista">{Array.from({ length: n }, (_, i) => <Pessoa k={i} key={i} />)}</div></Raiz>;
export const EsqueletoLista = ({ rotulo = "Carregando…" }) => <Raiz rotulo={rotulo}><Recentes n={4} /></Raiz>;
export const EsqueletoAdmin = ({ rotulo = "Carregando a administração…" }) => <Raiz rotulo={rotulo} classe="cg-admin"><div className="cg-cards" aria-hidden="true">{[0, 1, 2, 3].map((i) => <div className="cg-card" key={i}><B w="50%" h={11} c="cg-claro" /><B w="40%" h={30} r={10} c="cg-claro" /></div>)}</div><B w="34%" h={16} /><div className="cg-lista" aria-hidden="true">{[0, 1, 2, 3, 4].map((i) => <Pessoa k={i} key={i} />)}</div></Raiz>;
const TIPOS = { inicio: EsqueletoInicio, lancamentos: EsqueletoLancamentos, contas: EsqueletoContas, pessoas: EsqueletoPessoas, lista: EsqueletoLista, admin: EsqueletoAdmin };
export default function Carregando({ tipo = "spinner", rotulo }) {
  if (tipo === "spinner") return <Spinner rotulo={rotulo || "Carregando…"} mostra={false} />;
  const Peca = TIPOS[tipo] || EsqueletoLista;
  return <Peca rotulo={rotulo} />;
}
