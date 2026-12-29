export function mobileMotion(trigger, sheet) {
  return `
${trigger} { transition: background-color .2s, transform .4s !important; }
${sheet} {
  transform-origin: top right;
  animation: catalog-sheet-in .4s cubic-bezier(.34, 1.56, .64, 1);
}
@keyframes catalog-sheet-in {
  from { opacity: 0; transform: translateY(-8.5px) scale(.9); }
}
@media (prefers-reduced-motion: reduce) {
  ${trigger} { transition: none !important; }
  ${sheet} { animation: none !important; }
}`
}
