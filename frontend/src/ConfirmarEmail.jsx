import { useEffect, useRef, useState } from "react";
import { CircleCheck, Link2Off, Mail, MailCheck } from "lucide-react";
import { api } from "./app-shared.js";
import { CampoSenha, Moldura, Ocupado, Reenviar, campo, retomarConvite } from "./entrada-pecas.jsx";

// A tela trocou sem recarregar: o foco vai para o título, e o leitor de tela anuncia onde a pessoa está.
function Titulo({ children }) {
  const ref = useRef(null);
  useEffect(() => { ref.current?.focus({ preventScroll: true }); }, []);
  return <h1 ref={ref} tabIndex={-1}>{children}</h1>;
}

// Tela do link do e-mail. Abrir não confirma nada (leitores automáticos de e-mail abrem links): pede a senha do cadastro e um toque.
export default function ConfirmarEmail({ token, onEntrar, onSair }) {
  const [tela, setTela] = useState("senha");
  const [senha, setSenha] = useState(""), [email, setEmail] = useState("");
  const [fazendo, setFazendo] = useState(false), [erro, setErro] = useState("");
  const [dados, setDados] = useState(null);

  async function confirmar(event) {
    event.preventDefault();
    if (fazendo) return;
    setFazendo(true); setErro("");
    try {
      setDados(await api("/api/auth/verify-email", { method: "POST", body: JSON.stringify({ token, password: senha, remember: true }) }));
      window.history.replaceState({}, "", "/"); // o link já foi usado: recarregar abre o app
      setTela("pronto");
    } catch (error) {
      if (error.code === "VERIFICATION_INVALID") setTela("invalido"); else setErro(error.message);
    } finally { setFazendo(false); }
  }
  function entrar() {
    const convite = retomarConvite();
    if (convite) window.location.assign(convite); else onEntrar(dados);
  }

  return <Moldura>
    {tela === "senha" && <form className="ent-form ent-caixa" onSubmit={confirmar}>
      <span className="ent-ico"><Mail size={30} aria-hidden="true" /></span>
      <h1>Confirme seu e-mail</h1>
      <p>Digite a senha que você criou no cadastro e toque em confirmar.</p>
      <CampoSenha id="confirm-password" valor={senha} aoMudar={setSenha} />
      <button className="ent-enter" disabled={fazendo}>{fazendo ? <Ocupado texto="Confirmando…" /> : "Confirmar e-mail"}</button>
      {erro && <p className="ent-retorno" role="alert">{erro}</p>}
      <a className="ent-link" href="/recuperar-senha">Esqueci minha senha</a>
      <small>Não foi você que se cadastrou? Feche esta página: sem a confirmação, ninguém entra.</small>
    </form>}
    {tela === "pronto" && <div className="ent-form ent-caixa">
      <span className="ent-ico ent-ok"><CircleCheck size={30} aria-hidden="true" /></span>
      <Titulo>E-mail confirmado</Titulo>
      <p>Tudo certo. Sua conta está pronta para usar.</p>
      <button type="button" className="ent-enter" onClick={entrar}>Entrar no FinanFlow</button>
    </div>}
    {tela === "invalido" && <div className="ent-form ent-caixa">
      <span className="ent-ico"><Link2Off size={30} aria-hidden="true" /></span>
      <Titulo>Este link não vale mais</Titulo>
      <p>Ele pode ter expirado, já ter sido usado ou ter sido trocado por um mais novo. Informe seu e-mail para receber outro.</p>
      {campo(Mail, <input id="resend-email" aria-label="E-mail" placeholder="E-mail" type="email" autoComplete="email" maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} />)}
      <Reenviar email={email} classe="ent-enter" rotulo="Enviar novo link" onPedir={() => document.getElementById("resend-email").value.trim() !== "" || (document.getElementById("resend-email").focus(), false)} />
      <button type="button" className="ent-link" onClick={onSair}>Ir para Entrar</button>
      <small>Já usa o FinanFlow? Entre e peça o link em Configurações, no seu perfil.</small>
    </div>}
  </Moldura>;
}

// Depois do cadastro: o mesmo texto para e-mail novo ou já usado, sem dizer qual dos dois.
export function ConfiraSeuEmail({ email, convite, onEntrar, onTrocar }) {
  return <div className="ent-form ent-caixa">
    <span className="ent-ico"><MailCheck size={30} aria-hidden="true" /></span>
    <Titulo>Confira seu e-mail</Titulo>
    <p>O próximo passo chega em instantes em <strong>{email}</strong>. Abra a mensagem para continuar.</p>
    <p>Não chegou? Olhe também no <strong>spam</strong>. O link vale por 24 horas.</p>
    {convite && <p>Seu convite do casal continua valendo: se abrir o e-mail em outro aparelho, toque de novo no link do convite depois de entrar.</p>}
    <Reenviar email={email} />
    <button type="button" className="ent-enter" onClick={onEntrar}>Ir para Entrar</button>
    <button type="button" className="ent-link" onClick={onTrocar}>Usar outro e-mail</button>
  </div>;
}
