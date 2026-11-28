import { Button } from "../../components/button";
import { useRequirementDownload } from "./use-requirement-download";

export function RequestRequirementDownload({ protocol, createRequirement }: { protocol: string; createRequirement: () => Promise<string> }) {
  const requirement = useRequirementDownload(createRequirement, protocol);
  return <div className="tw:grid tw:justify-items-start tw:gap-2">
    <Button variant="outline" onClick={requirement.download} disabled={requirement.downloading}>
      {requirement.downloading ? "Gerando..." : "Baixar requerimento"}
    </Button>
    {requirement.error && <p className="form-error" role="alert">{requirement.error}</p>}
  </div>;
}
