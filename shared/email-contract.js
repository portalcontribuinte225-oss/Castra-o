import { emailUses, getEmailUse } from "./email-uses-contract.js";
import { isUseOn, normalizeUseSwitches } from "./use-switches-contract.js";

export const EMAIL_SETTINGS_PERMISSION = "email_settings";
// The switches belong to each municipality; the account and its single template live in the environment.
export const EMAIL_ACTIVE_USES_CONFIG_KEY = "email_active_uses";
export const EMAIL_ID_PATTERN = /^[A-Za-z0-9_-]{1,200}$/;

// What the screen says about each image of the municipality (brasão and department logo), which reaches the e-mail through a public address.
export const EmailImageStatus = Object.freeze({ READY: "ready", MISSING: "missing", NO_PUBLIC_URL: "no_public_url" });

// Reads the stored `email_active_uses` row. An explicit `false` is kept because password recovery is on by default.
export const normalizeEmailActiveUses = (stored) => normalizeUseSwitches(stored, emailUses);

export const isEmailUseActive = (activeUses, key) => isUseOn(activeUses, getEmailUse(key));
