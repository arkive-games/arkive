import copy from './progressLocale.json'

export function ProgressWarning({retry}: {retry:()=>void}) {
  const lang = document.documentElement.lang
  const text = copy[lang as keyof typeof copy] ?? copy[lang.split('-')[0] as keyof typeof copy] ?? copy.en
  return <div role="alert" className="fixed bottom-4 start-1/2 z-[var(--arkive-layer-sheet)] -translate-x-1/2 rounded-md border bg-background p-2 text-sm"><button type="button" onClick={() => retry()}>{text}</button></div>
}
