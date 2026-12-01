// The tags of an attendance: the START option that opened it and the ones the team added.
export function AttendanceTagList({ tags, className = "" }: { tags: string[]; className?: string }) {
  if (!tags.length) return null;
  return (
    <span className={`tw:flex tw:min-w-0 tw:flex-wrap tw:gap-1 ${className}`.trim()}>
      {tags.map((tag) => (
        <span
          key={tag}
          className="tw:max-w-full tw:truncate tw:rounded-full tw:border tw:border-solid tw:border-card-border tw:bg-card-page tw:px-2 tw:text-xs tw:leading-5 tw:text-ui-text"
        >
          {tag}
        </span>
      ))}
    </span>
  );
}
