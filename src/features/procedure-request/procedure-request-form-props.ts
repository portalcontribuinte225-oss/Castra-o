import type { AnyRecord } from "../../types";
import type { RegisteredRequestContext } from "../registered-animals/registered-animal-types";

export interface ProcedureRequestFormProps {
  createRequest: (payload: AnyRecord) => Promise<AnyRecord>;
  currentUser: AnyRecord;
  onRegisteredAnimal?: () => void;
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
  initialSchedule?: string;
  initialScheduleOccurrenceKey?: string;
  initialCampaignNeighborhood?: string;
  initialType?: string;
  initialMunicipalityId?: string;
  municipality?: AnyRecord | null;
}
