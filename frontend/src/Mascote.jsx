// Mascote do FinanFlow: uma coruja marinho e dourada, desenhada por nós em SVG.
export default function Mascote({ size = 200, className = "" }) {
  return (
    <svg className={`mascote ${className}`} width={size} height={size} viewBox="0 0 200 200" aria-hidden="true" focusable="false">
      <ellipse cx="100" cy="188" rx="52" ry="6" fill="#0F1B4D" opacity=".12" />
      {/* orelhas e corpo */}
      <path d="M48 62 C40 44 38 28 42 14 C56 20 70 28 80 38 Z" fill="#1B2A6B" />
      <path d="M152 62 C160 44 162 28 158 14 C144 20 130 28 120 38 Z" fill="#1B2A6B" />
      <path d="M100 30 C146 30 164 66 164 108 C164 154 138 182 100 182 C62 182 36 154 36 108 C36 66 54 30 100 30 Z" fill="#0F1B4D" />
      {/* asa esquerda em repouso, direita acenando */}
      <path d="M40 96 C22 112 22 144 44 160 C54 142 54 116 40 96 Z" fill="#1B2A6B" />
      <g className="mascote-asa"><path d="M158 112 C176 104 190 86 190 66 C172 68 156 80 150 98 Z" fill="#1B2A6B" /><path d="M164 102 C174 96 180 88 184 78" fill="none" stroke="#C9A24A" strokeWidth="3" strokeLinecap="round" /></g>
      {/* barriga com penas */}
      <path d="M100 98 C130 98 142 120 140 142 C138 164 122 176 100 176 C78 176 62 164 60 142 C58 120 70 98 100 98 Z" fill="#F5EFE0" />
      <g fill="none" stroke="#C9A24A" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"><path d="M76 134 l8 7 l8 -7" /><path d="M108 134 l8 7 l8 -7" /><path d="M92 152 l8 7 l8 -7" /></g>
      {/* rosto */}
      <circle cx="74" cy="80" r="29" fill="#E8C873" /><circle cx="126" cy="80" r="29" fill="#E8C873" />
      <circle cx="74" cy="80" r="22" fill="#FFFFFF" /><circle cx="126" cy="80" r="22" fill="#FFFFFF" />
      <g className="mascote-olhos"><circle cx="78" cy="81" r="12" fill="#0F1B4D" /><circle cx="122" cy="81" r="12" fill="#0F1B4D" /><circle cx="82" cy="76" r="4" fill="#FFFFFF" /><circle cx="126" cy="76" r="4" fill="#FFFFFF" /></g>
      <path d="M100 90 L109 101 Q100 114 91 101 Z" fill="#C9A24A" />
      {/* pés */}
      <g fill="none" stroke="#C9A24A" strokeWidth="6" strokeLinecap="round"><path d="M78 182 v6 M88 183 v6 M112 183 v6 M122 182 v6" /></g>
    </svg>
  );
}
