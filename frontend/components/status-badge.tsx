type StatusBadgeProps = {
  label?: string;
  tone?: "amber" | "green" | "red";
};

export function StatusBadge({ label = "Infrastructure", tone = "amber" }: StatusBadgeProps) {
  const color = {
    amber: "bg-amber-400",
    green: "bg-accent",
    red: "bg-red-400"
  }[tone];

  return (
    <div className="flex items-center gap-2 rounded border border-line bg-surface px-3 py-1.5 text-xs text-slate-300">
      <span className={`h-2 w-2 rounded-full ${color}`} />
      {label}
    </div>
  );
}
