import { useEffect, useRef, useState } from "react";

// Arrastar para reordenar (dedo, mouse e caneta) pela alça do card; o toque no card em si não é afetado.
// items: contas na ordem atual; getEl(id): <li> do card; onReorder(from, to): chamado ao soltar.
export default function useDragReorder({ items, getEl, onReorder }) {
  const [drag, setDrag] = useState(null); // { id, index, dy, to }
  const start = useRef(null);
  const lastY = useRef(0);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  function targetIndex(centerY) {
    const { id } = start.current;
    let to = 0;
    for (const item of itemsRef.current) {
      const key = String(item._id);
      if (key === id) continue;
      const rect = getEl(key)?.getBoundingClientRect();
      if (rect && rect.top + rect.height / 2 < centerY) to += 1;
    }
    return to;
  }

  function update(clientY) {
    if (!start.current) return;
    lastY.current = clientY;
    const dy = clientY - start.current.y + (window.scrollY - start.current.scroll);
    const to = targetIndex(start.current.center + (clientY - start.current.y));
    setDrag((current) => (current && (current.dy !== dy || current.to !== to) ? { ...current, dy, to } : current));
  }

  // Rola a página sozinha quando o card chega perto da borda da tela.
  const dragging = drag?.id;
  useEffect(() => {
    if (!dragging) return undefined;
    let frame;
    const tick = () => {
      const y = lastY.current;
      if (y < 90) { window.scrollBy(0, -14); update(y); }
      else if (y > window.innerHeight - 110) { window.scrollBy(0, 14); update(y); }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    document.body.classList.add("is-reordering");
    return () => { cancelAnimationFrame(frame); document.body.classList.remove("is-reordering"); };
  }, [dragging]);

  function handlers(account, index) {
    const id = String(account._id);
    return {
      onPointerDown(event) {
        if (event.pointerType === "mouse" && event.button !== 0) return;
        const rect = getEl(id)?.getBoundingClientRect();
        if (!rect) return;
        event.currentTarget.setPointerCapture?.(event.pointerId);
        start.current = { id, index, y: event.clientY, scroll: window.scrollY, center: rect.top + rect.height / 2 };
        lastY.current = event.clientY;
        setDrag({ id, index, dy: 0, to: index });
      },
      onPointerMove(event) { if (start.current?.id === id) update(event.clientY); },
      onPointerUp() {
        if (start.current?.id !== id) return;
        const from = start.current.index;
        const to = targetIndex(start.current.center + (lastY.current - start.current.y));
        start.current = null;
        setDrag(null);
        if (to !== from) onReorder(from, to, id);
      },
      onPointerCancel() { if (start.current?.id === id) { start.current = null; setDrag(null); } },
      onClick(event) { event.stopPropagation(); },
      onKeyDown(event) {
        const step = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
        if (!step) return;
        event.preventDefault();
        const to = index + step;
        if (to >= 0 && to < itemsRef.current.length) onReorder(index, to, id);
      },
    };
  }

  return { drag, handlers };
}
