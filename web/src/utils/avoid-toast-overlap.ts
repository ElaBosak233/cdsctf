// A page and its dialog can both be mounted. The dialog takes precedence.
export function avoidToastOverlap(footer: HTMLDivElement) {
  const popup = footer.closest("[data-slot=dialog-content]");
  const container = popup ?? footer.closest("form") ?? footer.parentElement;
  const property = popup ? "--dialog-toast-offset" : "--form-toast-offset";
  const style = document.documentElement.style;
  const reset = () => style.removeProperty(property);

  function measure() {
    const { top, bottom, right } = footer.getBoundingClientRect();
    // Sonner uses a 356px column with a 24px inset. Leave room for two lines.
    if (
      innerWidth - right < 380 &&
      innerHeight - bottom < 104 &&
      top < innerHeight
    ) {
      style.setProperty(property, `${innerHeight - top + 12}px`);
    } else {
      reset();
    }
  }

  const observer = new ResizeObserver(measure);
  if (container) observer.observe(container);
  observer.observe(footer);
  popup?.addEventListener("animationend", measure);
  window.addEventListener("scroll", measure, true);
  window.addEventListener("resize", measure);
  return () => {
    reset();
    observer.disconnect();
    popup?.removeEventListener("animationend", measure);
    window.removeEventListener("scroll", measure, true);
    window.removeEventListener("resize", measure);
  };
}
