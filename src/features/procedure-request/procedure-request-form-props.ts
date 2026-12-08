import type { AnyRecord } from "../../types";
import type { PublicScheduleKind, PublicScheduleSelection } from "../registered-animals/procedure-intent";
import type { RegisteredRequestContext } from "../registered-animals/registered-animal-types";
import type { useNeighborhoodCatalog } from "../neighborhoods/use-neighborhood-catalog";

export interface ProcedureRequestFormProps {
  createRequest: (payload: AnyRecord) => Promise<AnyRecord>;
  currentUser: AnyRecord;
  onRegisteredAnimal?: (selection: PublicScheduleSelection) => void;
  internalSimple?: boolean;
  selectedMunicipalityId?: string;
  onBack?: () => void;
  backLabel?: string;
  onDone?: (request: AnyRecord) => void;
  registeredContext?: RegisteredRequestContext | null;
  contextLoading?: boolean;
  onRequestTypeChange?: (id: string) => void;
  requestTypes?: AnyRecord[];
  aiSettings?: AnyRecord;
  speciesOptions?: AnyRecord[];
  documentTypes?: AnyRecord[];
  breeds?: AnyRecord[];
  neighborhoods?: AnyRecord[];
  neighborhoodCatalog?: ReturnType<typeof useNeighborhoodCatalog>;
  initialScheduleKind?: PublicScheduleKind;
  initialScheduleSelection?: PublicScheduleSelection;
  initialType?: string;
  initialMunicipalityId?: string;
  municipality?: AnyRecord | null;
}
