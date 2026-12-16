/** Decorative ink paths, drawn in currentColor so they follow the theme. Shared by the auth aside and the landing hero. */
export function FloatingPaths({ position, className }: { position: number; className?: string }) {
  const paths = Array.from({ length: 36 }, (_, i) => ({
    id: i,
    d: `M-${380 - i * 5 * position} -${189 + i * 6}C-${380 - i * 5 * position} -${189 + i * 6} -${312 - i * 5 * position} ${216 - i * 6} ${152 - i * 5 * position} ${343 - i * 6}C${616 - i * 5 * position} ${470 - i * 6} ${684 - i * 5 * position} ${875 - i * 6} ${684 - i * 5 * position} ${875 - i * 6}`,
    width: 0.5 + i * 0.03,
  }));
  return (
    <svg className={`absolute inset-0 h-full w-full ${className ?? ''}`} viewBox="0 0 696 316" fill="none">
      {paths.map((p) => (
        <path key={p.id} d={p.d} stroke="currentColor" strokeWidth={p.width} strokeOpacity={0.05 + p.id * 0.012} />
      ))}
    </svg>
  );
}
