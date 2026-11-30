import type { LucideIcon } from "lucide-react";

export function AttendancePlaceholder({ icon: Icon, title, description }: {
  icon: LucideIcon;
  title: string;
  description: string;
}) {
  return (
    <div className="attendance-placeholder" role="status">
      <span className="attendance-placeholder-icon"><Icon size={22} aria-hidden="true" /></span>
      <h2>{title}</h2>
      <p>{description}</p>
    </div>
  );
}
