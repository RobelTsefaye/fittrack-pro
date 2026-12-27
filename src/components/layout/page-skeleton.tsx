/** Generic route-level loading skeleton (used by loading.tsx files). */
export function PageSkeleton({
  blocks = [32, 48, 48],
}: {
  /** Heights (in tailwind units of 0.25rem) for the placeholder cards. */
  blocks?: number[];
}) {
  return (
    <div className="space-y-4" aria-hidden>
      <div className="pb-4">
        <div className="skeleton h-14 max-w-[16rem]" />
      </div>
      {blocks.map((h, i) => (
        <div
          key={i}
          className="skeleton !rounded-[28px]"
          style={{ height: `${h * 0.25}rem` }}
        />
      ))}
    </div>
  );
}
