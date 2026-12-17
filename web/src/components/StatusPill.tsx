import type { ViharStatus } from '../lib/vihars';

const tone: Record<ViharStatus, { wrap: string; dot: string; label: string }> = {
  active: { wrap: 'bg-green-bg text-green', dot: 'bg-green', label: 'Active' },
  planned: { wrap: 'bg-cream-deep text-brand-deep', dot: 'bg-sunshine', label: 'Planned' },
  completed: { wrap: 'bg-ink/5 text-faint', dot: 'bg-faint/60', label: 'Completed' },
};

export default function StatusPill({ status }: { status: ViharStatus }) {
  const { wrap, dot, label } = tone[status];
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-[0.06em] ${wrap}`}>
      <span className={`size-1.5 rounded-full ${dot}`} aria-hidden="true" />
      {label}
    </span>
  );
}
