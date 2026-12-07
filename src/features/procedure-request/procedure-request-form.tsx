import { useRef, useState } from "react";
import { BadgeCheck, ImagePlus, PlusCircle, RefreshCw } from "lucide-react";
import { Button } from "../../components/button";
import { Card } from "../../components/card";
import { DocumentPreviewModal } from "../../components/document-preview-modal";
import { configTextareaStyle } from "../../components/ui";
import { initialAiSettings, initialSpecies } from "../../domain";
import { animalRequestTypeIds } from "../../../shared/request-types-contract.js";
import { breedOptionsForAnimal } from "../../../shared/breed-options-contract.js";
import { RegisteredRequestSelection } from "../registered-animals/registered-request-selection";
import { ReusableDocumentChoices } from "../registered-animals/reusable-document-choices";
import { ReusableDocumentPreview } from "../registered-animals/reusable-document-preview";
import { DeclarationDialog } from "../request-document/declaration-dialog";
import { emptyFollowUp } from "../request-follow-up/follow-up";
import { AnimalAccordionCard } from "../request-procedures/animal-accordion-card";
import { AnimalFields } from "../request-procedures/animal-fields";
import { RequestProcedureList } from "../request-procedures/request-procedure-list";
import { animalHeader, needsProcedure } from "../request-procedures/request-procedures";
import { RequesterStep } from "../request-requester/requester-step";
import { RequestFormLayout } from "../request-steps/request-form-layout";
import { RequestStep } from "../request-steps/request-steps";
import { PublicSchedulePicker } from "../schedule-picker/public-schedule-picker";
import { CampaignStops } from "../schedule-picker/campaign-stops";
import { AppointmentSummary } from "../schedule-picker/appointment-summary";
import { ScheduleKind, scheduleLocationAddress, scheduleSlotLabel } from "../../../shared/schedule-contract.js";
import type { AvailableScheduleDay } from "../registered-animals/use-schedule-availability";
import { DocumentScannerUpload } from "./document-scanner-upload";
import type { ProcedureRequestFormProps } from "./procedure-request-form-props";
import { useProcedureRequestDraft } from "./use-procedure-request-draft";

export function ProcedureRequestForm(props: ProcedureRequestFormProps) {
  const { onRegisteredAnimal, onBack, backLabel = "Voltar ao início", internalSimple = false, municipality,
    registeredContext, contextLoading = false, aiSettings = initialAiSettings,
    speciesOptions = initialSpecies } = props;
  const {
    steps: { currentStepIndex, formStep, submitAttempted, stepInvalid, navigateToStep },
    requester: { firstRequest, setFirstRequest, tutorship, tutorshipFixed, tutorKnown, requiresTutorIdentity,
      requestData, setRequestData, updateRequestField, neighborhoodList, tutorContacts, followUp, setFollowUp, followUpPolicy,
      nameIssue, nameInvalid, cpfInvalid, cepIssue, setCepIssue },
    animalDraft: { registered, selectedRequestTypes, configuredRequestTypes, hasConfiguredTypes, breedContext, animals,
      expandedAnimal, setExpandedAnimal, addAnimal, duplicatePreviousAnimal, applyFirstProceduresToAll,
      changeProcedures, updateAnimal, selectSpecies, selectRegisteredProcedure, removeAnimal },
    calendar: { availability, scheduleDays, scheduleKind, chooseScheduleKind, selectSchedule, selectedDay, selectedSlot },
    attachments: { accepted, setAccepted, animalPhotoLoading, documentUploads, reusedDocuments, selectedTypeDocuments,
      previewDocument, setPreviewDocument, declarationOpen, setDeclarationOpen, reusedPreview, setReusedPreview,
      handleDocumentFile, handleAnimalPhotoFile, removeDocumentFile, selectReusableDocument, removeReusableDocument },
    submission: { submit, submitting, submissionError, disabled: submitDisabled, tutorName },
  } = useProcedureRequestDraft(props);
  const [changingStop, setChangingStop] = useState(false);
  const usingCampaign = scheduleKind === ScheduleKind.CAMPAIGN;
  const enteredFromCampaign = props.initialCampaignNeighborhood !== undefined;
  const appointment = selectedDay ? { ...selectedDay, address: scheduleLocationAddress(selectedDay), ...selectedSlot } : null;
  const animalPhotoInput = useRef<HTMLInputElement>(null);
  const activeSpecies = Array.from(new Set<string>(
    speciesOptions
      .filter((item) => item.active !== false)
      .map((item) => item.name)
      .filter(Boolean),
  ));
  const animalActionColor = internalSimple ? "tw:text-[color:var(--blue)]" : "tw:text-[color:var(--ui-action)]";
  const animalActionStyle = `tw:min-w-0 tw:flex-1 tw:text-center ${animalActionColor}`;
  const uploadedPhoto = documentUploads.animal_photo;
  const missingAcceptance = submitAttempted && !accepted;

  function selectStop(day: AvailableScheduleDay) {
    selectSchedule(day.date, day.occurrenceKey);
    setChangingStop(false);
  }

  return (
    <>
      <RequestFormLayout
        stepIndex={currentStepIndex}
        stepInvalid={stepInvalid}
        internal={internalSimple}
        exit={onBack ? { label: backLabel, onClick: onBack } : undefined}
        onNavigate={navigateToStep}
        onSubmit={submit}
        submitting={submitting}
        submitDisabled={submitDisabled}
        error={submissionError}
        actions={formStep === RequestStep.ANIMAL && !registered && (
          <>
            <Button className={animalActionStyle} variant="outline" onClick={addAnimal}>
              <PlusCircle size={18} aria-hidden="true" />
              Adicionar outro animal
            </Button>
            <Button className={animalActionStyle} variant="outline" onClick={duplicatePreviousAnimal}>
              <RefreshCw size={18} aria-hidden="true" />
              Repetir os dados do anterior
            </Button>
          </>
        )}
      >
          {enteredFromCampaign && usingCampaign && formStep !== RequestStep.DOCUMENTS && (
            <div className="form-section">
              {appointment && <AppointmentSummary appointment={appointment} changeLabel="Trocar parada" onChange={() => setChangingStop((value) => !value)} />}
              {changingStop && formStep !== RequestStep.SCHEDULE && <CampaignStops days={scheduleDays} neighborhood={requestData.neighborhood}
                minimumVacancies={animals.length} onSelect={selectStop} />}
            </div>
          )}
          {formStep === RequestStep.TUTOR && <div className="form-section">
            <RequesterStep
              entry={onRegisteredAnimal ? { first: firstRequest, onFirst: () => setFirstRequest(true), onRegistered: onRegisteredAnimal } : undefined}
              tutorship={tutorship}
              tutorshipFixed={tutorshipFixed}
              tutorKnown={tutorKnown}
              showErrors={submitAttempted}
              onTutorshipChange={(value) => {
                // The acceptance of the notices belongs to the answer it was given under: a new answer starts it unchecked again.
                if (value !== tutorship) setFollowUp({ ...emptyFollowUp });
                updateRequestField("tutorship", value);
              }}
              tutorFields={{
                data: requestData,
                identityRequired: requiresTutorIdentity,
                nameInvalid,
                nameIssue,
                cpfInvalid,
                neighborhoodNames: neighborhoodList,
                showErrors: submitAttempted,
                municipality: !internalSimple && municipality?.name ? { name: municipality.name, state: municipality.state || "", cep: municipality.cep } : undefined,
                cepIssue, onCepIssue: setCepIssue,
                onChange: (patch) => setRequestData((current) => ({ ...current, ...patch })),
              }}
              contacts={tutorContacts}
              followUp={followUp}
              onFollowUpChange={setFollowUp}
              policy={{ loading: followUpPolicy.loading, error: followUpPolicy.error, phoneEnabled: followUpPolicy.phoneEnabled, retry: followUpPolicy.retry }}
            />
          </div>}

          {formStep === RequestStep.ANIMAL && <div className="form-section">
            {registeredContext ? <><RegisteredRequestSelection context={registeredContext} requestTypes={configuredRequestTypes} selectedType={selectedRequestTypes[0]?.name || ""}
              onSelectType={selectRegisteredProcedure} draft={animals[0]} submitAttempted={submitAttempted}
              onChipChange={(field, value) => updateAnimal(0, field, value)} />{contextLoading && <p role="status">Atualizando os requisitos do procedimento...</p>}</> : <>
            {animals.map((animal, index) => {
              const header = animalHeader(animal, index);
              return (
                <AnimalAccordionCard
                  key={`animal-${index}`}
                  index={index}
                  title={header.title}
                  detail={header.detail}
                  open={animals.length === 1 || expandedAnimal === index}
                  collapsible={animals.length > 1}
                  onToggle={() => setExpandedAnimal(expandedAnimal === index ? -1 : index)}
                >
                  <AnimalFields
                    procedures={(
                      <RequestProcedureList
                        types={configuredRequestTypes}
                        selectedIds={animalRequestTypeIds(animal)}
                        onChange={(ids) => changeProcedures(index, ids)}
                        invalid={submitAttempted && needsProcedure(animal)}
                      />
                    )}
                    animal={animal}
                    speciesNames={activeSpecies}
                    breedOptions={breedOptionsForAnimal(animal, breedContext)}
                    neighborhoodNames={neighborhoodList}
                    submitAttempted={submitAttempted}
                    onChange={(field, value) => updateAnimal(index, field, value)}
                    onSelectSpecies={(value) => selectSpecies(index, value)}
                  />
                  {animals.length > 1 && (
                    <Button className="tw:self-start" variant="danger" onClick={() => { removeAnimal(index); setExpandedAnimal(Math.max(0, index - 1)); }}>
                      Remover animal {index + 1}
                    </Button>
                  )}
                </AnimalAccordionCard>
              );
            })}
            {animals.length > 1 && hasConfiguredTypes && (
              <div className="tw:flex tw:gap-2.5">
                <Button variant="outline" onClick={applyFirstProceduresToAll} disabled={animalRequestTypeIds(animals[0]).length === 0}>
                  Aplicar os procedimentos do Animal 1 a todos
                </Button>
              </div>
            )}
            </>}
          </div>}

          {formStep === RequestStep.SCHEDULE && <div className="form-section">
            {!internalSimple && !enteredFromCampaign && <fieldset className="tw:m-0 tw:flex tw:flex-wrap tw:gap-2 tw:border-0 tw:p-0">
              <legend className="tw:mb-2 tw:text-sm tw:font-semibold">Onde prefere ser atendido?</legend>
              <Button variant={usingCampaign ? "primary" : "outline"} aria-pressed={usingCampaign} onClick={() => chooseScheduleKind(ScheduleKind.CAMPAIGN)}>Buscão perto de você</Button>
              <Button variant={scheduleKind === ScheduleKind.REGULAR ? "primary" : "outline"} aria-pressed={scheduleKind === ScheduleKind.REGULAR} onClick={() => chooseScheduleKind(ScheduleKind.REGULAR)}>Unidade fixa</Button>
            </fieldset>}
            {(internalSimple || scheduleKind) && availability.loading && <p role="status">Carregando vagas disponíveis...</p>}
            {(internalSimple || scheduleKind) && availability.error && <p className="form-error" role="alert">{availability.error} <Button variant="outline" onClick={availability.refresh}>Tentar novamente</Button></p>}
            {usingCampaign && availability.ready && <>
              {(!selectedDay || changingStop) && <CampaignStops days={scheduleDays} neighborhood={requestData.neighborhood} minimumVacancies={animals.length} onSelect={selectStop} />}
              {selectedDay && !changingStop && <>
                {!enteredFromCampaign && appointment && <AppointmentSummary appointment={appointment} changeLabel="Ver outras paradas do Buscão" onChange={() => setChangingStop(true)} />}
                <fieldset className="tw:m-0 tw:flex tw:flex-wrap tw:gap-2 tw:border-0 tw:p-0">
                  <legend className="tw:mb-2 tw:text-sm tw:font-semibold">Escolha a faixa de horário</legend>
                  {selectedDay.slots.map((slot) => <Button key={slot.time} variant={selectedSlot?.time === slot.time ? "primary" : "outline"}
                    disabled={slot.remaining < Math.max(animals.length, 1)} aria-pressed={selectedSlot?.time === slot.time}
                    onClick={() => selectSchedule(selectedDay.date, selectedDay.occurrenceKey, slot.time)}>
                    {scheduleSlotLabel(slot)} · {slot.remaining === 1 ? "1 vaga" : `${slot.remaining} vagas`}
                  </Button>)}
                </fieldset>
              </>}
            </>}
            {!usingCampaign && (internalSimple || scheduleKind === ScheduleKind.REGULAR) && availability.ready && (
              <PublicSchedulePicker
                internal={internalSimple}
                scheduleDays={scheduleDays}
                rangeStart={availability.from}
                selectedDate={requestData.schedule}
                selectedOccurrenceKey={requestData.scheduleOccurrenceKey}
                animalCount={animals.length}
                onSelect={selectSchedule}
                title="Escolha o melhor dia para o atendimento"
                hint="Os dias em destaque têm vagas. Toque em um para escolher."
              />
            )}
            {!internalSimple && scheduleKind === ScheduleKind.REGULAR && appointment && <AppointmentSummary appointment={appointment} />}
            {internalSimple && (
              <label className="tw:grid tw:min-w-0 tw:gap-1.5 tw:text-sm tw:font-medium tw:text-ui-text">
                <span>Observações internas</span>
                <textarea
                  data-ui-input=""
                  className={`${configTextareaStyle} tw:min-h-24 tw:resize-y`}
                  value={requestData.notes}
                  onChange={(event) => updateRequestField("notes", event.target.value)}
                  placeholder="Registre orientações, atendimento no balcão ou ponto de atenção para a equipe."
                />
              </label>
            )}
          </div>}

          {formStep === RequestStep.DOCUMENTS && <div className="form-section">
            {!internalSimple && appointment && <AppointmentSummary appointment={appointment} onChange={() => navigateToStep(RequestStep.SCHEDULE)} />}
            <Card className="form-sub-card documents-step-card">
              <div className="documents-step-header">
                <span className="form-sub-card-title">{internalSimple ? "Documentos" : "Quase lá! Faltam só os documentos"}</span>
                {internalSimple && <small>Anexe os comprovantes do tutor. Os pendentes ficam para conferência da equipe.</small>}
              </div>

              <div className="documents-step-grid">
                <aside className="documents-photo-column">
                  <Card className="tw:grid tw:overflow-hidden tw:text-center">
                    {/* The whole card picks the photo: a click anywhere attaches it, or replaces the one already attached. */}
                    <button
                      type="button"
                      className="tw:grid tw:w-full tw:justify-items-center tw:gap-3 tw:border-0 tw:bg-transparent tw:p-3 tw:text-inherit tw:enabled:hover:bg-card-page tw:focus-visible:outline-2 tw:focus-visible:-outline-offset-2 tw:focus-visible:outline-ui-accent"
                      disabled={animalPhotoLoading}
                      aria-label={`${uploadedPhoto ? "Substituir" : "Anexar"} foto do animal`}
                      onClick={() => animalPhotoInput.current?.click()}
                    >
                      {uploadedPhoto?.dataUrl ? (
                        <img className="tw:max-h-40 tw:w-full tw:rounded-[var(--ui-radius-md)] tw:object-contain" src={uploadedPhoto.dataUrl} alt="Foto do animal" />
                      ) : <ImagePlus size={22} aria-hidden="true" className="tw:text-ui-accent" />}
                      <span className="tw:text-sm tw:font-medium" role={animalPhotoLoading ? "status" : undefined}>
                        {animalPhotoLoading ? "Carregando foto..." : reusedDocuments.animal_photo?.fileName || "Foto do animal"}
                      </span>
                      <small className="tw:text-ui-muted">{reusedDocuments.animal_photo ? "Foto reaproveitada" : "Opcional"}</small>
                    </button>
                    <input ref={animalPhotoInput} type="file" accept="image/*" hidden onClick={(event) => { event.currentTarget.value = ""; }} onChange={(event) => handleAnimalPhotoFile(event.target.files?.[0])} />
                    {uploadedPhoto && (
                      <div className="tw:flex tw:flex-wrap tw:justify-center tw:gap-2 tw:px-3 tw:pb-3">
                        {uploadedPhoto.dataUrl && <Button variant="outline" onClick={() => setPreviewDocument(uploadedPhoto)}>Ver foto</Button>}
                        <Button variant="danger" onClick={() => removeDocumentFile("animal_photo")}>Remover foto</Button>
                      </div>
                    )}
                  </Card>
                  {registeredContext && !contextLoading && <ReusableDocumentChoices candidates={registeredContext.documents.filter((candidate) => candidate.documentId === "animal_photo")} selected={reusedDocuments.animal_photo} onSelect={(candidate) => selectReusableDocument("animal_photo", candidate)} onPreview={setReusedPreview} onRemove={() => removeReusableDocument("animal_photo")} />}
                </aside>

                <div className="documents-main-column">
                  <div className="documents-list-card">
                    {selectedRequestTypes.length === 0 && (
                      <div className="doc-empty-note">
                        <BadgeCheck size={16} />
                        <span>Nenhum documento obrigatório para este cadastro.</span>
                      </div>
                    )}
                    {selectedTypeDocuments.map((document) => {
                      const upload = documentUploads[document.id];
                      const selectedReuse = reusedDocuments[document.id];
                      return (
                        <div key={document.id}>
                        {registeredContext && !contextLoading && <ReusableDocumentChoices candidates={registeredContext.documents.filter((candidate) => candidate.documentId === document.id)} selected={selectedReuse} onSelect={(candidate) => selectReusableDocument(document.id, candidate)} onPreview={setReusedPreview} onRemove={() => removeReusableDocument(document.id)} />}
                        {!selectedReuse && <DocumentScannerUpload
                          document={document}
                          upload={upload}
                          aiActive={aiSettings.active && document.analysisRules?.useAi !== false}
                          onUpload={(file) => handleDocumentFile(document, file)}
                          onRemove={() => removeDocumentFile(document.id)}
                          onPreview={internalSimple ? undefined : setPreviewDocument}
                        />}
                        </div>
                      );
                    })}
                  </div>

                  {!internalSimple && <div className="doc-declaration">
                    <p>
                      <span>Declaração de responsabilidade</span>{" · "}
                      <button
                        type="button"
                        className="tw:rounded-sm tw:border-0 tw:bg-transparent tw:p-0 tw:text-[color:var(--blue)] tw:underline tw:underline-offset-2 tw:hover:no-underline tw:focus-visible:outline-2 tw:focus-visible:outline-offset-2 tw:focus-visible:outline-[color:var(--blue)]"
                        onClick={() => setDeclarationOpen(true)}
                      >
                        Ler
                      </button>
                    </p>
                    <label className={`tw:flex tw:min-h-10 tw:cursor-pointer tw:items-center tw:gap-2 tw:text-sm ${missingAcceptance ? "tw:text-ui-danger" : "tw:text-ui-text"}`}>
                      <input type="checkbox" className="tw:size-5 tw:shrink-0 tw:accent-ui-accent tw:focus-visible:outline-2 tw:focus-visible:outline-offset-2 tw:focus-visible:outline-ui-accent" aria-invalid={missingAcceptance || undefined} checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
                      <span>Li e concordo<span className="required-asterisk">*</span></span>
                    </label>
                  </div>}
                </div>
              </div>
            </Card>
          </div>}
      </RequestFormLayout>
      {previewDocument && <DocumentPreviewModal document={previewDocument} onClose={() => setPreviewDocument(null)} external={!internalSimple} />}
      {declarationOpen && <DeclarationDialog municipalityName={municipality?.name || ""} tutorName={tutorName} onClose={() => setDeclarationOpen(false)} />}
      {reusedPreview && registeredContext && <ReusableDocumentPreview key={`${reusedPreview.attachmentId}:${reusedPreview.reuseRef.hash}`} animalId={registeredContext.animal.id} candidate={reusedPreview} onClose={() => setReusedPreview(null)} />}
    </>
  );
}
