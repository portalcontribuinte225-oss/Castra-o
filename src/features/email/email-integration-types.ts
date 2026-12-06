// One message the system can send by e-mail, and whether the municipality turned it on.
export interface EmailUseRow {
  key: string;
  kind: string;
  label: string;
  active: boolean;
}

export interface EmailIdentitySummary {
  name: string;
  departmentName: string;
  brasao: string;
  departmentLogo: string;
}

// Whether the platform's account is integrated (it lives in the server's variables and never reaches the screen), the messages and
// how the municipality appears in the e-mails.
export interface EmailSettings {
  integrated: boolean;
  municipal: boolean;
  uses: EmailUseRow[];
  identity: EmailIdentitySummary | null;
}
