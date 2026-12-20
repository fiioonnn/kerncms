export function revealField(field: HTMLElement, delay = 0) {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  field.scrollIntoView({ block: "center", behavior: reduced ? "instant" : "smooth" });
  const control = field.querySelector<HTMLElement>('input:not([type=hidden]), textarea, [contenteditable=true], [role=combobox], [role=switch], button');
  const ring = "0 0 0 1px var(--color-accent)";
  const pulse = control?.animate([
    { boxShadow: ring },
    { boxShadow: reduced ? ring : "0 0 0 2px var(--color-accent), 0 0 0 6px var(--color-accent-soft)" },
    { boxShadow: ring },
  ], { duration: 950, iterations: 2, delay: reduced ? 0 : delay, easing: "ease-in-out" });
  return () => pulse?.cancel();
}
