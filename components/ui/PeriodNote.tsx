export function PeriodNote({ label, detail }: { label: string; detail?: string }) {
  return <p className="text-xs text-slate-500 mt-1 mb-3">{label}{detail ? ` · ${detail}` : ''}</p>
}
