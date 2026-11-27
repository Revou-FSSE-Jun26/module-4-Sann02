import BaseBadge from '@/components/shared/BaseBadge';

interface ColumnHeaderProps {
  name: string;
  cardCount: number;
}

function ColumnHeader({ name, cardCount }: ColumnHeaderProps) {
  return (
    <div className="mb-2 flex items-center justify-between">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-700">{name}</h2>
      <BaseBadge color="blue">{cardCount}</BaseBadge>
    </div>
  );
}

export default ColumnHeader;
