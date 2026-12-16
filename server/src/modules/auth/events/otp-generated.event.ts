import { OtpPurpose } from "@common/enums/OtpPurpose";
import type { Language } from "@common/i18n/language";

export type RegistrationChannel = "self" | "organization";

export type OtpGeneratedEvent = {
  email: string;
  plainOtp: string;
  purpose: OtpPurpose;
  /** Present when registration was triggered by an organization (trusted register). */
  registrationChannel?: RegistrationChannel;
  organizationName?: string;
  /**
   * Present only for the self-serve organization admin signup (F12). When set,
   * the mail listener sends the org-admin welcome email (org name + this
   * username + code) instead of the member-invite email. Member invites and
   * ops provisioning leave this undefined.
   */
  adminUsername?: string;
  /** Full URL to the web verify-email page (includes email query). */
  verifyUrl?: string;
  /**
   * Language of the request that asked for the code (its `Accept-Language`).
   * The code emails are written in it; absent means English. The organization
   * emails stay in English for now.
   */
  language?: Language;
};
