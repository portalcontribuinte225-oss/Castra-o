import { AnimalTutorship } from "../../../shared/request-tutorship-contract.js";
import { availableFollowUpContacts, getFollowUpIssues } from "../request-follow-up/follow-up";
import type { FollowUpValue, TutorContacts } from "../request-follow-up/follow-up";
import { RegistrationContactFields } from "../tutor-access/registration-contact-fields";
import { formatPhone } from "../../utils";
import { TutorStepFields } from "../tutor-access/tutor-step-fields";
import type { TutorStepFieldsProps } from "../tutor-access/tutor-step-fields";
import { FollowUpQuestion } from "./follow-up-question";
import { ProfileContacts } from "./profile-contacts";
import { TutorshipQuestion } from "./tutorship-question";

export interface RequesterStepProps {
  // The ids of AnimalTutorship, or "" while the question has no answer.
  tutorship: string;
  // The person is a tutor already (the account, or a registered animal): there is nothing to ask about the tutorship.
  tutorshipFixed: boolean;
  // The tutor's data come from the account or the registered animal: only the notices are asked.
  tutorKnown: boolean;
  showErrors: boolean;
  onTutorshipChange: (tutorship: string) => void;
  tutorFields: TutorStepFieldsProps;
  // The contacts typed in this step (or the profile's): the notices go to them, with nothing to type twice.
  contacts: TutorContacts;
  followUp: FollowUpValue;
  onFollowUpChange: (value: FollowUpValue) => void;
  policy: { loading: boolean; error: string; phoneEnabled: boolean; retry: () => void };
}

export function RequesterStep({ tutorship, tutorshipFixed, tutorKnown, showErrors, onTutorshipChange, tutorFields, contacts, followUp, onFollowUpChange, policy }: RequesterStepProps) {
  const reachable = availableFollowUpContacts(contacts, policy.phoneEnabled);
  const noticeIssue = followUp.enabled ? getFollowUpIssues(followUp, contacts, policy.phoneEnabled)[0] || "" : "";
  // The contacts are known before the answer with a tutor, and asked after a yes without one (null).
  const question = (known: TutorContacts | null) => (
    <FollowUpQuestion value={followUp} onChange={onFollowUpChange} reachable={known} phoneEnabled={policy.phoneEnabled}
      loading={policy.loading} error={policy.error} onRetry={policy.retry} invalid={showErrors && followUp.enabled === null} />
  );
  const issue = showErrors && noticeIssue ? <p className="form-error" role="alert">{noticeIssue}</p> : null;
  return (
    <>
      {!tutorshipFixed && <TutorshipQuestion value={tutorship} onChange={onTutorshipChange} invalid={showErrors && !tutorship} />}
      {tutorKnown && <><ProfileContacts reachable={reachable} />{question(reachable)}{issue}</>}
      {!tutorKnown && tutorship === AnimalTutorship.WITH_TUTOR && (
        <div className="requester-reveal">
          <TutorStepFields {...tutorFields} />
          {question(reachable)}
          {issue}
        </div>
      )}
      {!tutorKnown && tutorship === AnimalTutorship.WITHOUT_TUTOR && (
        <div className="requester-reveal">
          {question(null)}
          {followUp.enabled && (
            <div className="requester-reveal">
              <RegistrationContactFields email={tutorFields.data.email} phone={tutorFields.data.phone} showErrors={showErrors}
                onEmailChange={(email) => tutorFields.onChange({ email })} onPhoneChange={(value) => tutorFields.onChange({ phone: formatPhone(value) })} />
              {issue}
            </div>
          )}
        </div>
      )}
    </>
  );
}
