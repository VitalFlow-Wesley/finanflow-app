import logoF from "./assets/finanflow-f.webp?no-inline";

// Logo F marinho/dourado aprovado (recortado do arquivo oficial, sobre fundo creme).
export default function FinanFlowMark({ size = 44, className = "" }) {
  return (
    <img
      className={`ff-mark ${className}`.trim()}
      src={logoF}
      width={size}
      height={size}
      alt="FinanFlow"
      decoding="async"
      draggable="false"
    />
  );
}
