import { Card } from "../../components/card";
import { RequestTextField } from "../request-steps/request-text-field";
import { registrationContactIssues } from "../tutor-data/tutor-data";

interface RegistrationContactFieldsProps {
  email: string;
  phone: string;
  onEmailChange: (value: string) => void;
  onPhoneChange: (value: string) => void;
  showErrors?: boolean;
}

export function RegistrationContactFields({ email, phone, onEmailChange, onPhoneChange, showErrors = false }: RegistrationContactFieldsProps) {
  const issues = registrationContactIssues(email, phone, showErrors, false);
  return (
    <Card className="form-sub-card">
      <span className="form-sub-card-title">Contato para os avisos</span>
      <div className="two-column-fields">
        <RequestTextField
          label="E-mail"
          error={issues.email}
          aria-label="E-mail para os avisos"
          type="email"
          autoComplete="email"
          maxLength={254}
          placeholder="E-mail"
          value={email}
          onChange={(event) => onEmailChange(event.target.value)}
        />
        <RequestTextField
          label="Celular"
          error={issues.phone}
          aria-label="Celular para os avisos"
          type="tel"
          autoComplete="tel"
          maxLength={16}
          placeholder="Celular com DDD"
          value={phone}
          onChange={(event) => onPhoneChange(event.target.value)}
        />
      </div>
    </Card>
  );
}
