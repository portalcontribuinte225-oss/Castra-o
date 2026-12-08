export function positionFloatingFieldPanel(panel: HTMLElement, trigger: HTMLElement, minimumWidth = 0) {
  const anchor = trigger.getBoundingClientRect();
  const gap = 6;
  const margin = 8;
  const viewportWidth = document.documentElement.clientWidth;
  const width = Math.min(Math.max(anchor.width, minimumWidth), viewportWidth - 2 * margin);
  panel.style.width = `${width}px`;
  panel.style.removeProperty("--floating-panel-height");
  const below = window.innerHeight - anchor.bottom - gap - margin;
  const above = anchor.top - gap - margin;
  const openAbove = below < panel.offsetHeight && above > below;
  panel.style.setProperty("--floating-panel-height", `${Math.max(0, openAbove ? above : below)}px`);
  panel.style.left = `${Math.max(margin, Math.min(anchor.left, viewportWidth - width - margin))}px`;
  panel.style.top = openAbove ? "auto" : `${anchor.bottom + gap}px`;
  panel.style.bottom = openAbove ? `${window.innerHeight - anchor.top + gap}px` : "auto";
}
