import { useEffect } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft } from "lucide-react";
import "./form-screen.css";

// Tela individual para formulários (nova conta, editar, mesclar, lançamentos…): cobre a tela,
// trava a rolagem do fundo e tem voltar claro. Só muda onde o formulário abre.
export default function FormScreen({ title, subtitle, onClose, children, label = "Fechar" }) {
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event) => { if (event.key === "Escape") onClose?.(); };
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = previous; window.removeEventListener("keydown", onKey); };
  }, [onClose]);
  return createPortal(
    <div className="form-screen" role="dialog" aria-modal="true" aria-label={title}>
      <header className="form-screen-head">
        <button className="form-screen-back" type="button" onClick={onClose} aria-label={label}><ChevronLeft size={22} aria-hidden="true" /></button>
        <div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
      </header>
      <div className="form-screen-body">{children}</div>
    </div>,
    document.getElementById("root") || document.body
  );
}
