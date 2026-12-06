// How a message reads, built by the server with example data and the same texts as the sending.
export interface EmailPreview {
  subject: string;
  title: string;
  greeting: string;
  paragraphs: string[];
  details: { label: string; value: string }[];
  code: string;
  actionLabel: string;
}

// One message the system can send by e-mail, whether the municipality turned it on, and its preview.
export interface EmailUseRow {
  key: string;
  kind: string;
  label: string;
  active: boolean;
  preview: EmailPreview;
}

export interface EmailIdentitySummary {
  name: string;
  departmentName: string;
  senderName: string;
  contact: string;
  email: string;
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
