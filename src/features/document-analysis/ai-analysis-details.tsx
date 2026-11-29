import type { AnyRecord } from "../../types";

export function AiAnalysisDetails({ criteriaResults }: { criteriaResults?: AnyRecord[] }) {
  if (!Array.isArray(criteriaResults) || criteriaResults.length === 0) return null;

  return (
    <div className="doc-criteria-results attachment-ai-criteria">
      {criteriaResults.map((item, index) => (
        <span key={`${item.criterion}-${index}`} className={item.met ? "is-met" : "is-missing"} title={item.reason || ""}>
          {item.criterion}
        </span>
      ))}
    </div>
  );
}
