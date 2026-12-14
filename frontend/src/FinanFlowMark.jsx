import escudo from "./assets/finanflow-escudo.webp";

// Logo FinanFlow aprovado: escudo verde escuro com borda dourada, monograma FF dourado
// e só as duas setinhas de dentro (sem seta de fora, sem slogan e sem texto).
// A arte é a imagem aprovada, recortada só no escudo e com fundo transparente.
const RATIO = 546 / 477;
export default function FinanFlowMark({ size = 44, className = "" }) {
  return (
    <img
      className={`ff-mark ${className}`.trim()}
      src={escudo}
      width={size}
      height={Math.round(size * RATIO)}
      alt="FinanFlow"
      decoding="async"
      draggable="false"
    />
  );
}
