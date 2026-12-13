/** Un destello de la estela que deja Alma al volar (WAAPI, se borra solo; máx. 14 a la vez por contenedor). */
export function sparkle(box: HTMLElement | null, x: number, y: number) {
  if (!box || box.childElementCount > 14) return;
  const d = document.createElement('span');
  const size = 4 + Math.random() * 5;
  d.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:${size}px;height:${size}px;border-radius:9999px;background:#fff;box-shadow:0 0 8px 2px rgba(182,155,255,.9);pointer-events:none`;
  box.appendChild(d);
  const a = d.animate(
    [{ opacity: 0.95, transform: 'translate(-50%,-50%) scale(1)' }, { opacity: 0, transform: `translate(-50%,-50%) translate(${(Math.random() - 0.5) * 18}px, ${10 + Math.random() * 16}px) scale(0.3)` }],
    { duration: 700, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' },
  );
  a.onfinish = () => d.remove();
}
