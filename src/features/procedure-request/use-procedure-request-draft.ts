import { useEffect, useState } from "react";
import type { AnyRecord } from "../../types";
import { initialAiSettings, initialBreeds, initialNeighborhoods, initialDocumentTypes, initialRequestTypes,
  initialSpecies, isPastScheduleDay, normalizeRequest } from "../../domain";
import { isValidCpf } from "../../utils";
import { RequestOrigin } from "../../../shared/request-contract.js";
import { AnimalTutorship, tutorshipRequiresTutor } from "../../../shared/request-tutorship-contract.js";
import { animalRequestTypeIds, resolveRequestTypes } from "../../../shared/request-types-contract.js";
import { submissionRequestTypes } from "../../../shared/request-procedure-contract.js";
import { microchipIssue } from "../request-procedures/request-microchip-field";
import { tutorAddressOf } from "../../../shared/tutor-address.js";
import { canManagePublicAnimalFlows } from "../animal-services/animal-flow-permissions";
import { neighborhoodNames } from "../neighborhoods/neighborhoods";
import { useBackLayer } from "../public-navigation/use-back-layer";
import { animalForRequest } from "../registered-animals/registered-request-data";
import { getAvailableScheduleSlot, selectScheduleOccurrence, useScheduleAvailability } from "../registered-animals/use-schedule-availability";
import { useCampaignSchedule } from "../schedule-picker/use-campaign-schedule";
import { ScheduleKind } from "../../../shared/schedule-contract.js";
import type { PublicScheduleKind, PublicScheduleSelection } from "../registered-animals/procedure-intent";
import { availableFollowUpContacts, emptyFollowUp, getFollowUpIssues } from "../request-follow-up/follow-up";
import type { FollowUpValue } from "../request-follow-up/follow-up";
import { useFollowUpPolicy } from "../request-follow-up/use-follow-up-policy";
import { applyProceduresToAll, blankAnimal, duplicateAnimal, needsProcedure, procedureSignature, withProceduresAt } from "../request-procedures/request-procedures";
import { RequestStep, publicRequestSteps, publicRequestStepsWithDocuments, requestSteps } from "../request-steps/request-steps";
import { validateTutorName } from "../../../shared/tutor-identity-contract.js";
import { registrationContactIssues } from "../tutor-data/tutor-data";
import { buildProcedureRequestPayload } from "./procedure-request-payload";
import type { ProcedureRequestFormProps } from "./procedure-request-form-props";
import { useProcedureRequestAttachments } from "./use-procedure-request-attachments";

const unavailableScheduleMessage = "Escolha uma data com vagas suficientes para todos os animais.";
const rejectedScheduleMessages = new Set([
  "A ocorrência da agenda mudou. Escolha a data e o local novamente.",
  "As vagas desse horário se esgotaram. Escolha outro horário.",
  "Escolha uma data disponível na agenda.",
]);

export function useProcedureRequestDraft({
  createRequest,
  // The public form only: "Animal já cadastrado" goes through the tutor's sign-in.
  onRegisteredAnimal,
  currentUser,
  internalSimple = false,
  selectedMunicipalityId = "",
  onDone,
  registeredContext,
  contextLoading = false,
  onRequestTypeChange,
  requestTypes = initialRequestTypes,
  aiSettings = initialAiSettings,
  speciesOptions = initialSpecies,
  documentTypes = initialDocumentTypes,
  breeds = initialBreeds,
  neighborhoods = initialNeighborhoods,
  neighborhoodCatalog,
  initialScheduleKind,
  initialScheduleSelection,
  initialType = "",
  initialMunicipalityId = "",
  municipality,
}: ProcedureRequestFormProps) {
  const registered = Boolean(registeredContext);
  // The tutor's data already exist: the account of a tutor with a complete profile, or the registered animal.
  const tutorKnown = registered || (currentUser.role === "tutor" && currentUser.profileComplete && isValidCpf(currentUser.cpf || ""));
  const [requestData, setRequestData] = useState({
    tutor: registeredContext?.tutor.name || registeredContext?.tutor.tutor || (canManagePublicAnimalFlows(currentUser.role) ? "" : currentUser.name),
    ...tutorAddressOf(registeredContext?.tutor || currentUser),
    ...(!internalSimple && municipality?.name && !tutorKnown && { city: municipality.name, state: municipality.state || "" }),
    cpf: registeredContext?.tutor.cpf || currentUser.cpf || "",
    email: currentUser.role === "tutor" ? registeredContext?.tutor.email ?? currentUser.email ?? "" : "",
    isFarmer: Boolean(currentUser.isFarmer || currentUser.is_farmer),
    latitude: "",
    longitude: "",
    tutorship: registeredContext?.animal.tutorship || "",
    phone: currentUser.role === "tutor" ? registeredContext?.tutor.phone ?? currentUser.phone ?? "" : "",
    notes: "",
    schedule: initialScheduleSelection?.date || "",
    municipalityId: initialMunicipalityId || currentUser.municipalityId || "",
    scheduleOccurrenceKey: initialScheduleSelection?.occurrenceKey || "",
    scheduleSlotTime: initialScheduleSelection?.time || "",
  });
  const [animalEdits, setAnimals] = useState<AnyRecord[]>([
    registeredContext ? { ...animalForRequest(registeredContext.animal), requestTypeIds: [] } : blankAnimal(),
  ]);
  const inheritedNeighborhood = !registered && !internalSimple && requestData.tutorship !== AnimalTutorship.WITHOUT_TUTOR ? requestData.neighborhood : "";
  const animals = animalEdits.map((animal) => !animal.neighborhood && inheritedNeighborhood ? { ...animal, neighborhood: inheritedNeighborhood } : animal);
  const [expandedAnimal, setExpandedAnimal] = useState(0);
  const [formStep, setFormStep] = useState(internalSimple ? RequestStep.TUTOR : initialScheduleSelection ? RequestStep.ANIMAL : RequestStep.SCHEDULE);
  const [scheduleReturnStep, setScheduleReturnStep] = useState<RequestStep | null>(null);
  const [neighborhoodCorrection, setNeighborhoodCorrection] = useState(false);
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [cepIssue, setCepIssue] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submissionError, setSubmissionError] = useState("");
  const [followUp, setFollowUp] = useState<FollowUpValue>(emptyFollowUp);
  const [firstRequest, setFirstRequest] = useState(false);
  const followUpMunicipalityId = selectedMunicipalityId || requestData.municipalityId || currentUser.municipalityId || "";
  const followUpPolicy = useFollowUpPolicy(followUpMunicipalityId);
  // The notices use the contacts from the tutor step or the profile.
  const tutorContacts = { email: requestData.email, phone: requestData.phone };
  const [scheduleKind, setScheduleKind] = useState(initialScheduleSelection?.kind || initialScheduleKind || ScheduleKind.REGULAR);
  const normalAvailability = useScheduleAvailability(internalSimple || scheduleKind === ScheduleKind.REGULAR ? followUpMunicipalityId : "");
  const campaign = useCampaignSchedule(scheduleKind === ScheduleKind.CAMPAIGN ? followUpMunicipalityId : "");
  const availability = scheduleKind === ScheduleKind.CAMPAIGN ? { ...campaign, from: "", ready: !campaign.loading && !campaign.error } : normalAvailability;
  const scheduleDays = internalSimple || scheduleKind === ScheduleKind.CAMPAIGN ? availability.days
    : availability.days.filter((day) => day.kind !== ScheduleKind.CAMPAIGN);
  const animalCount = Math.max(animals.length, 1);
  const selectedDay = selectScheduleOccurrence(scheduleDays, requestData.schedule, requestData.scheduleOccurrenceKey, animalCount);
  const selectedSlot = internalSimple ? getAvailableScheduleSlot(selectedDay, animalCount, requestData.scheduleSlotTime)
    : selectedDay?.slots.find((slot) => slot.time === requestData.scheduleSlotTime) || null;
  const selectedScheduleHasCapacity = Boolean(selectedDay && !isPastScheduleDay(selectedDay.date) && selectedSlot && selectedSlot.remaining >= animalCount);
  const scheduleSelection: PublicScheduleSelection | null = selectedScheduleHasCapacity && selectedDay && selectedSlot
    ? { date: selectedDay.date, occurrenceKey: selectedDay.occurrenceKey, time: selectedSlot.time, kind: scheduleKind } : null;

  useEffect(() => {
    if (!registeredContext) return;
    // The procedure chosen for the animal outlives the refresh of its context that the choice itself triggers.
    setAnimals(([previous]) => {
      const animal = animalForRequest(registeredContext.animal);
      const sameAnimal = previous?.id === animal.id;
      const edit = sameAnimal && !animal.microchip ? { hasChip: previous.hasChip, microchip: previous.microchip } : {};
      return [{ ...animal, ...edit, requestTypeIds: sameAnimal ? animalRequestTypeIds(previous) : [] }];
    });
    const tutor = registeredContext.tutor;
    setRequestData((current) => ({ ...current, ...tutorAddressOf(tutor), tutor: tutor.name || tutor.tutor || "", cpf: tutor.cpf,
      email: tutor.email ?? current.email, phone: tutor.phone ?? current.phone, tutorship: registeredContext.animal.tutorship || "" }));
  }, [registeredContext]);

  useEffect(() => {
    setFollowUp({ ...emptyFollowUp });
  }, [followUpMunicipalityId]);

  useEffect(() => {
    if (initialMunicipalityId) {
      setRequestData((current) => ({ ...current, municipalityId: initialMunicipalityId }));
    }
  }, [initialMunicipalityId]);

  const configuredRequestTypes = submissionRequestTypes(registeredContext?.requestTypes || requestTypes, followUpMunicipalityId, internalSimple)
    .filter((type, index, items) => items.findIndex((item) => item.name === type.name) === index);
  const hasConfiguredTypes = configuredRequestTypes.length > 0;
  const breedContext = { requestTypes: configuredRequestTypes, breeds, speciesOptions };
  const neighborhoodList = followUpMunicipalityId ? neighborhoodNames(neighborhoodCatalog?.items ?? neighborhoods, followUpMunicipalityId) : [];

  // A procedure asked for from outside (the animal's own screen) starts as the procedure of the first animal.
  useEffect(() => {
    const type = initialType ? configuredRequestTypes.find((item) => item.name === initialType) : null;
    if (type?.id) setAnimals((current) => (animalRequestTypeIds(current[0]).length ? current : withProceduresAt(current, 0, [type.id], breedContext)));
  }, [initialType, hasConfiguredTypes]);

  // The request types the animals ask for, together: they decide the steps, the tutor and the documents of the request.
  const selectedRequestTypes = resolveRequestTypes({ animals }, configuredRequestTypes);
  const missingProcedure = (animal: AnyRecord) => needsProcedure(animal)
    || animalRequestTypeIds(animal).some((id) => !configuredRequestTypes.some((type) => type.id === id));
  // Whoever is a tutor already (the account, or a registered animal) is not asked whether the animal has one: the answer is "with tutor".
  const tutorshipFixed = registered || currentUser.role === "tutor";
  const tutorship = registeredContext ? (registeredContext.animal.tutorship || AnimalTutorship.WITH_TUTOR)
    : currentUser.role === "tutor" ? AnimalTutorship.WITH_TUTOR : requestData.tutorship;
  const requiresTutorIdentity = currentUser.role === "tutor" || tutorshipRequiresTutor(tutorship);
  const showsTutorFields = tutorship === AnimalTutorship.WITH_TUTOR && !tutorKnown;
  const activeCepIssue = showsTutorFields ? cepIssue : "";
  const withoutTutor = tutorship === AnimalTutorship.WITHOUT_TUTOR && !tutorKnown;
  const neighborhoodRequired = internalSimple || withoutTutor || neighborhoodCorrection;
  const reachableContacts = availableFollowUpContacts(tutorContacts, followUpPolicy.phoneEnabled);
  // A yes to the notices is sent only with a contact they can reach; without one the step says what is missing.
  const noticesEnabled = followUp.enabled === true && Boolean(reachableContacts.email || reachableContacts.phone);
  const noticesIssues = followUp.enabled ? getFollowUpIssues(followUp, tutorContacts, followUpPolicy.phoneEnabled) : [];
  // Without a tutor nothing about one is sent, whatever was typed before the answer changed; the contacts go only for the notices.
  const sent = requiresTutorIdentity ? requestData
    : { ...requestData, tutor: "", cpf: "", cep: "", address: "", neighborhood: "", city: "", state: "", latitude: "", longitude: "", ...(noticesEnabled ? {} : { email: "", phone: "" }) };
  const attachments = useProcedureRequestAttachments({
    requestTypes: selectedRequestTypes, documentTypes, registeredContext, contextLoading, aiSettings,
    municipalityId: requestData.municipalityId || selectedMunicipalityId || initialMunicipalityId || currentUser?.municipalityId || "",
    onPhotoError: setSubmissionError,
  });
  const { accepted, animalPhotoLoading, requiredDocsApproved, hasUploadNeedingReplacement, hasUnsendableDocument,
    uploadedDocumentsToSend, reusedDocuments, previewDocument, setPreviewDocument, declarationOpen, setDeclarationOpen,
    reusedPreview, setReusedPreview, selectedTypeDocuments } = attachments;
  const contactIssues = registrationContactIssues(requestData.email, requestData.phone, showsTutorFields || (withoutTutor && followUp.enabled === true), showsTutorFields);
  const nameIssue = validateTutorName(requestData.tutor);
  const cpfValid = isValidCpf(requestData.cpf);
  const cpfRequired = requiresTutorIdentity || Boolean(requestData.cpf);
  const requiredIssues = getRequestValidationIssues();
  const canSubmit = requiredIssues.length === 0;
  const requiresDocuments = selectedTypeDocuments.some((document) => document.required);
  const steps = internalSimple ? requestSteps : requiresDocuments ? publicRequestStepsWithDocuments : publicRequestSteps;
  const currentStepIndex = steps.findIndex((item) => item.step === formStep);
  // Outside the team, the phone's back goes to the previous step and closes the windows of the form.
  const backOnPage = !internalSimple;
  useBackLayer(backOnPage && (currentStepIndex > 0 || scheduleReturnStep !== null), () => {
    if (formStep === RequestStep.SCHEDULE) cancelScheduleChange();
    else navigateToStep(steps[currentStepIndex - 1].step);
  });
  useBackLayer(backOnPage && Boolean(previewDocument), () => setPreviewDocument(null));
  useBackLayer(backOnPage && declarationOpen, () => setDeclarationOpen(false));
  useBackLayer(backOnPage && Boolean(reusedPreview), () => setReusedPreview(null));
  function chooseScheduleKind(kind: PublicScheduleKind) {
    if (scheduleKind === kind) return;
    setScheduleKind(kind);
    setRequestData((current) => ({ ...current, schedule: "", scheduleOccurrenceKey: "", scheduleSlotTime: "" }));
    setSubmissionError("");
  }

  function selectSchedule(date: string, occurrenceKey: string, time = "") {
    setRequestData((current) => ({ ...current, schedule: date, scheduleOccurrenceKey: occurrenceKey, scheduleSlotTime: time }));
    setSubmissionError("");
  }

  function continueWithSchedule(date: string, occurrenceKey: string, time: string) {
    const day = selectScheduleOccurrence(scheduleDays, date, occurrenceKey);
    if (!day || !time || isPastScheduleDay(date) || !getAvailableScheduleSlot(day, animalCount, time)) {
      setSubmissionError(unavailableScheduleMessage);
      return;
    }
    selectSchedule(date, occurrenceKey, time);
    finishScheduleStep();
  }

  function finishScheduleStep() {
    setFormStep(scheduleReturnStep ?? RequestStep.ANIMAL);
    setScheduleReturnStep(null);
    setSubmitAttempted(false);
    setSubmissionError("");
  }

  function changeSchedule(returnStep: RequestStep, message = "") {
    setScheduleReturnStep(returnStep);
    setSubmitAttempted(false);
    setSubmissionError(message);
    setFormStep(RequestStep.SCHEDULE);
  }

  function cancelScheduleChange() {
    if (scheduleReturnStep === null) return;
    setFormStep(selectedScheduleHasCapacity ? scheduleReturnStep : RequestStep.ANIMAL);
    setScheduleReturnStep(null);
    setSubmissionError("");
  }

  function checkSchedule(returnStep: RequestStep) {
    if (selectedScheduleHasCapacity) return true;
    if (availability.loading) {
      setSubmissionError("Aguarde a confirmação das vagas.");
      return false;
    }
    const group = animalCount === 1 ? "1 animal" : `${animalCount} animais`;
    const remaining = selectedSlot?.remaining || 0;
    const vacancies = remaining === 1 ? "1 vaga" : `${remaining} vagas`;
    const message = selectedSlot && selectedDay && !isPastScheduleDay(selectedDay.date)
      ? `Você cadastrou ${group} e o horário escolhido tem ${vacancies}. ${unavailableScheduleMessage}`
      : `O horário escolhido não está disponível. ${unavailableScheduleMessage}`;
    changeSchedule(returnStep, message);
    return false;
  }

  // Every change to the animals that can change the procedures of the whole request goes through here: what was attached for the old
  // requirements is dropped, as it was when the single request type changed.
  function commitAnimals(next: AnyRecord[], expand?: number) {
    if (procedureSignature(next) !== procedureSignature(animals)) {
      attachments.resetForProcedureChange();
    }
    setAnimals(next);
    if (expand !== undefined) setExpandedAnimal(expand);
  }

  function addAnimal() {
    commitAnimals([...animalEdits, blankAnimal()], animalEdits.length);
  }

  function duplicatePreviousAnimal() {
    commitAnimals(duplicateAnimal(animalEdits, animalEdits.length - 1), animalEdits.length);
  }

  function applyFirstProceduresToAll() {
    commitAnimals(applyProceduresToAll(animalEdits, 0, breedContext));
  }

  function changeProcedures(index: number, ids: string[]) {
    commitAnimals(withProceduresAt(animalEdits, index, ids, breedContext));
  }

  function updateAnimal(index, field, value) {
    setAnimals((current) =>
      current.map((animal, animalIndex) => (animalIndex === index ? { ...animal, [field]: value } : animal)),
    );
  }

  // Changing the species changes the breed options, so the chosen breed is cleared.
  function selectSpecies(index, value) {
    setAnimals((current) =>
      current.map((animal, animalIndex) => (
        animalIndex === index && animal.species !== value ? { ...animal, species: value, breedDescription: "" } : animal
      )),
    );
  }

  // The animal of an existing registration asks for one procedure: choosing it asks for the requirements of that procedure again.
  function selectRegisteredProcedure(name) {
    const type = configuredRequestTypes.find((item) => item.name === name);
    if (!type?.id || animalRequestTypeIds(animals[0])[0] === type.id) return;
    commitAnimals(withProceduresAt(animals, 0, [type.id], breedContext));
    onRequestTypeChange?.(type.id);
  }

  function removeAnimal(indexToRemove) {
    commitAnimals(animalEdits.filter((_, index) => index !== indexToRemove));
  }

  function updateRequestField(field, value) {
    setRequestData((current) => ({ ...current, [field]: value }));
  }

  function getRequestValidationIssues() {
    const issues = [];
    if (animalPhotoLoading) issues.push("Aguarde a leitura da foto do animal.");
    if (onRegisteredAnimal && !firstRequest) issues.push("Informe como deseja solicitar.");
    if (!tutorshipFixed && !tutorship) issues.push("Informe se o animal tem alguém que cuida dele.");
    if (followUp.enabled === null) issues.push("Informe se quer receber avisos sobre a solicitação.");
    const filledAnimals = animals.length > 0 ? animals : [{}];
    if (registered && (contextLoading || registeredContext.eligibility?.canSubmit === false)) issues.push(registeredContext.eligibility?.reason || "Aguarde a validação do cadastro ou procure o atendimento.");

    // The term and the required documents are the public form's only; everything else is asked of both forms.
    if (!internalSimple && !accepted) issues.push("Leia e aceite a declaração para encerrar o cadastro.");
    if (!requestData.schedule) issues.push("Escolha uma data disponível.");
    else if (!selectedScheduleHasCapacity) issues.push(unavailableScheduleMessage);
    filledAnimals.forEach((animal, index) => {
      const chipIssue = microchipIssue(animal);
      if (chipIssue) issues.push(filledAnimals.length > 1 ? `Animal ${index + 1} · ${chipIssue}` : chipIssue);
      if (registered) {
        if (missingProcedure(animal)) issues.push("Selecione o tipo de solicitação.");
        if (!animal.species || !animal.sex || !animal.breedType) issues.push("O cadastro do animal está incompleto. Procure o atendimento para conferência.");
        return;
      }
      const label = filledAnimals.length > 1 ? ` do animal ${index + 1}` : " do animal";
      if (missingProcedure(animal)) issues.push(`Escolha ao menos um procedimento${label}.`);
      if (!animal.species) issues.push(`Selecione a espécie${label}.`);
      if (!animal.sex) issues.push(`Selecione o sexo${label}.`);
      if (!animal.breedType) issues.push(`Informe se a raça é definida ou indefinida${label}.`);
      if (!animal.neighborhood) issues.push(`Informe o bairro${label}.`);
    });
    if (!internalSimple && !requiredDocsApproved) issues.push("Anexe ou reaproveite os documentos obrigatórios. Arquivos pendentes serão conferidos pela equipe.");
    if (hasUploadNeedingReplacement) issues.push("Um dos arquivos anexados não corresponde ao documento solicitado. Anexe o comprovante correto antes de continuar.");
    if (hasUnsendableDocument) issues.push("Aguarde a análise ou remova o anexo recusado antes de continuar.");
    if (cpfRequired && !cpfValid) issues.push("Informe um CPF válido.");
    if (requiresTutorIdentity && nameIssue) issues.push(nameIssue);
    if (!registered && contactIssues.email) issues.push(contactIssues.email);
    if (contactIssues.phone) issues.push(contactIssues.phone);
    if (activeCepIssue) issues.push(activeCepIssue);
    if (followUp.enabled) {
      if (!followUpPolicy.ready) issues.push(followUpPolicy.error || "Aguarde o carregamento dos canais de acompanhamento.");
      issues.push(...noticesIssues);
    }

    return issues;
  }

  function getStepIssues(step = formStep) {
    if (step === RequestStep.TUTOR) {
      return [
        !tutorship,
        ...(showsTutorFields ? [!cpfValid, nameIssue] : []),
        contactIssues.email, contactIssues.phone, activeCepIssue,
        followUp.enabled === null,
        ...(followUp.enabled ? [!followUpPolicy.ready, ...noticesIssues] : []),
      ].filter(Boolean);
    }

    if (step === RequestStep.ANIMAL) {
      if (onRegisteredAnimal && !firstRequest) return [true];
      if (registered && (contextLoading || registeredContext.eligibility?.canSubmit === false)) return [true];
      return animals
        .flatMap((animal) => [
          missingProcedure(animal),
          !animal.species,
          !animal.sex,
          !animal.breedType,
          !registered && neighborhoodRequired && !animal.neighborhood,
          microchipIssue(animal),
        ])
        .filter(Boolean);
    }

    if (step === RequestStep.SCHEDULE) {
      return [!requestData.schedule || !selectedScheduleHasCapacity].filter(Boolean);
    }

    if (step === RequestStep.DOCUMENTS) {
      return [!internalSimple && !requiredDocsApproved, !internalSimple && !accepted, hasUploadNeedingReplacement, hasUnsendableDocument].filter(Boolean);
    }

    return [];
  }

  function navigateToStep(targetStep) {
    const targetIndex = steps.findIndex((item) => item.step === targetStep);
    if (targetIndex < 0 || targetIndex === currentStepIndex) return;

    if (targetIndex < currentStepIndex) {
      if (!internalSimple && targetStep === RequestStep.SCHEDULE) {
        changeSchedule(formStep);
        return;
      }
      setSubmitAttempted(false);
      setSubmissionError("");
      setFormStep(targetStep);
      return;
    }

    if (!internalSimple && formStep === RequestStep.SCHEDULE && selectedScheduleHasCapacity && scheduleReturnStep !== null) {
      finishScheduleStep();
      return;
    }

    for (let index = currentStepIndex; index < targetIndex; index += 1) {
      const step = steps[index].step;
      if (getStepIssues(step).length > 0) {
        setSubmitAttempted(true);
        setFormStep(step);
        return;
      }
      if (!internalSimple && step === RequestStep.ANIMAL && !checkSchedule(RequestStep.TUTOR)) return;
      if (!internalSimple && step === RequestStep.TUTOR && !checkAnimalNeighborhoods()) return;
    }

    setSubmitAttempted(false);
    setSubmissionError("");
    setFormStep(targetStep);
  }

  function checkAnimalNeighborhoods() {
    if (registered) return true;
    const index = animals.findIndex((animal) => !animal.neighborhood);
    if (index === -1) return true;
    setNeighborhoodCorrection(true);
    setExpandedAnimal(index);
    setFormStep(RequestStep.ANIMAL);
    setSubmitAttempted(true);
    setSubmissionError("Informe o bairro onde vive cada animal.");
    return false;
  }

  function useRegisteredAnimal() {
    if (checkSchedule(RequestStep.ANIMAL) && scheduleSelection) onRegisteredAnimal?.(scheduleSelection);
  }

  async function submit() {
    setSubmitAttempted(true);
    setSubmissionError("");
    if (submitting) return;
    if (!internalSimple && (!checkSchedule(formStep) || !checkAnimalNeighborhoods())) return;
    if (!canSubmit) {
      const firstInvalidStep = steps.find((item) => getStepIssues(item.step).length > 0);
      const nextMessage = requiredIssues[0] || "Revise os dados obrigatórios antes de enviar.";
      setSubmissionError(nextMessage);
      if (firstInvalidStep && firstInvalidStep.step !== formStep) {
        setFormStep(firstInvalidStep.step);
      }
      return;
    }
    setSubmitting(true);
    try {
      // The staff and the public send the same request; each adds only what is its own: the notes and the origin, or the term.
      const own = internalSimple
        ? { notes: sent.notes || "", tags: [], origin: RequestOrigin.INTERNAL }
        : { declarationAccepted: accepted };
      const payload = await buildProcedureRequestPayload({
        sent, currentUser, scheduleDays, animals, selectedRequestTypes, registeredContext, tutorship,
        followUpMunicipalityId, noticesEnabled, tutorContacts, phoneEnabled: followUpPolicy.phoneEnabled,
        uploadedDocumentsToSend, reusedDocuments,
      });
      await sendRequest({ ...payload, ...own });
    } finally {
      setSubmitting(false);
    }
  }

  async function sendRequest(payload: AnyRecord) {
    try {
      const created = await createRequest(payload);
      const protocol = String(created?.protocol || "").trim();
      if (!protocol) {
        setSubmissionError("Não foi possível obter o protocolo. Confira o envio antes de tentar novamente.");
        return;
      }
      onDone?.(normalizeRequest({ ...payload, ...created,
        tutor: created.tutor_name ?? created.tutor,
        email: created.tutor_email ?? created.email,
        workflowData: created.workflow_data || created.workflowData || payload.workflowData, protocol }));
    } catch (err) {
      const rejectedSchedule = rejectedScheduleMessages.has(err?.message);
      if (err?.status === 409 || rejectedSchedule) availability.refresh();
      if (!internalSimple && rejectedSchedule) {
        setRequestData((current) => ({ ...current, scheduleSlotTime: "" }));
        changeSchedule(formStep, err.message);
      } else {
        setSubmissionError(err?.message || "Falha ao enviar solicitação. Tente novamente.");
      }
    }
  }

  return {
    steps: { steps, currentStepIndex, formStep, requiresDocuments, submitAttempted, stepInvalid: submitAttempted && getStepIssues(formStep).length > 0,
      navigateToStep },
    requester: { firstRequest, setFirstRequest, useRegisteredAnimal, tutorship, tutorshipFixed, tutorKnown, requiresTutorIdentity,
      requestData, setRequestData, updateRequestField, neighborhoodList, tutorContacts, followUp, setFollowUp, followUpPolicy, cepIssue, setCepIssue,
      nameIssue, nameInvalid: submitAttempted && requiresTutorIdentity && Boolean(nameIssue),
      cpfInvalid: submitAttempted && cpfRequired && !cpfValid },
    animalDraft: { registered, selectedRequestTypes, configuredRequestTypes, hasConfiguredTypes, breedContext, animals,
      expandedAnimal, setExpandedAnimal, addAnimal, duplicatePreviousAnimal, applyFirstProceduresToAll,
      changeProcedures, updateAnimal, selectSpecies, selectRegisteredProcedure, removeAnimal, neighborhoodRequired },
    calendar: { availability, scheduleDays, scheduleKind, chooseScheduleKind, selectSchedule, continueWithSchedule, selectedDay,
      selectedSlot: selectedScheduleHasCapacity ? selectedSlot : null, selectedScheduleHasCapacity, animalCount, scheduleReturnStep,
      changeSchedule, cancelScheduleChange, canChooseScheduleKind: !initialScheduleKind && !initialScheduleSelection && scheduleReturnStep === null },
    attachments,
    submission: { submit, submitting, submissionError, disabled: animalPhotoLoading || contextLoading
      || registeredContext?.eligibility?.canSubmit === false
      || (followUp.enabled === true && (!followUpPolicy.ready || noticesIssues.length > 0)),
      tutorName: sent.tutor || (currentUser.role === "tutor" ? currentUser.name : "") },
  };
}
