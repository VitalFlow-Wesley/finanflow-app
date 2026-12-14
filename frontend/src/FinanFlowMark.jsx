// Logo FinanFlow: escudo verde com monograma de dois F dourados (um espelhado), com a barra de cima em comum.
// Só as duas setas de dentro (as pontas das hastes dos F, apontando para baixo); as setas de fora do desenho anterior foram removidas.
// Cores: dourado #DBB673 sobre azul-marinho #151C45 (sem verde). Estilos inline para não sofrerem com regras globais de svg.
const GOLD = "#DBB673";
const GREEN = "#151C45";
export default function FinanFlowMark({ size = 44, className = "" }) {
  const line = { fill: "none", stroke: GOLD, strokeWidth: 3.2, strokeLinecap: "butt", strokeLinejoin: "miter" };
  return (
    <svg className={`ff-mark ${className}`.trim()} viewBox="0 0 64 72" width={size} height={Math.round(size * 72 / 64)} role="img" aria-label="FinanFlow">
      <path d="M32 3 57 10v26c0 17-11 28-25 33C18 64 7 53 7 36V10z" style={{ fill: GREEN, stroke: GOLD, strokeWidth: 2.6, strokeLinejoin: "round" }} />
      <path d="M32 7.5 53 13.600v22c0 14-9.400 23.500-21 28C20.400 59.100 11 49.600 11 35.600v-22z" style={{ fill: "none", stroke: GOLD, strokeWidth: 0.9, opacity: 0.8 }} />
      {/* F da esquerda e F da direita (espelhado); a barra de cima é contínua */}
      <path d="M17.4 20H46.6" style={line} />
      <path d="M19 20V44M19 32H28" style={line} />
      <path d="M45 20V44M45 32H36" style={line} />
      {/* as duas setas de dentro: pontas das hastes */}
      <path d="M15 43H23L19 51z" style={{ fill: GOLD, stroke: "none" }} />
      <path d="M41 43H49L45 51z" style={{ fill: GOLD, stroke: "none" }} />
    </svg>
  );
}
