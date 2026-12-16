import { Injectable, Logger } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";

import { OtpPurpose } from "@common/enums/OtpPurpose";
import { DEFAULT_LANGUAGE, Language } from "@common/i18n/language";

import { OtpGeneratedEvent } from "@src/modules/auth/events/otp-generated.event";
import { OrganizationInviteCreatedEvent } from "@src/modules/organization/events/organization-invite-created.event";
import { MailService } from "./mail.service";
import { renderOtpEmail } from "./templates/email-layout";

const OTP_EXPIRY_MINUTES = 15;

/**
 * The words of the code emails (sign-up, password reset, new device), per
 * language. The organization emails use the English ones until they are
 * translated too.
 */
const OTP_STRINGS: Record<
  Language,
  {
    intro: string;
    securityNote: string;
    signoff: string;
    templates: Record<
      OtpPurpose | "default",
      { subject: (code: string) => string; heading: string }
    >;
  }
> = {
  en: {
    intro: "Your one-time verification code is:",
    // Anti-phishing warning. Lead clause (up to first period) is emphasised by
    // the renderer. TalkUp never asks for this code by phone, email, or chat.
    securityNote:
      "Do NOT share this code with anyone. Only enter it on the official TalkUp website. If someone asks you for it, it could be a scam.",
    signoff: "— The TalkUp Team",
    templates: {
      [OtpPurpose.REGISTER]: {
        subject: (code) => `${code} is your TalkUp verification code`,
        heading: "Confirm your email",
      },
      [OtpPurpose.RESET_PASSWORD]: {
        subject: (code) => `${code} is your TalkUp password reset code`,
        heading: "Password reset request",
      },
      [OtpPurpose.NEW_DEVICE]: {
        subject: (code) => `${code} is your TalkUp device verification code`,
        heading: "New device verification",
      },
      default: {
        subject: (code) => `${code} is your TalkUp verification code`,
        heading: "Verification required",
      },
    },
  },
  fr: {
    intro: "Votre code de vérification à usage unique\u00a0:",
    securityNote:
      "Ne communiquez ce code à personne. Saisissez-le uniquement sur le site officiel de TalkUp. Si quelqu’un vous le demande, il peut s’agir d’une arnaque.",
    signoff: "— L’équipe TalkUp",
    templates: {
      [OtpPurpose.REGISTER]: {
        subject: (code) => `${code} est votre code de vérification TalkUp`,
        heading: "Confirmez votre adresse e-mail",
      },
      [OtpPurpose.RESET_PASSWORD]: {
        subject: (code) =>
          `${code} est votre code de réinitialisation du mot de passe TalkUp`,
        heading: "Réinitialisation du mot de passe",
      },
      [OtpPurpose.NEW_DEVICE]: {
        subject: (code) =>
          `${code} est votre code de vérification d’appareil TalkUp`,
        heading: "Vérification d’un nouvel appareil",
      },
      default: {
        subject: (code) => `${code} est votre code de vérification TalkUp`,
        heading: "Vérification requise",
      },
    },
  },
};

@Injectable()
export class MailListener {
  private readonly logger = new Logger(MailListener.name);

  constructor(private readonly mailService: MailService) {}

  @OnEvent("auth.otp_generated", { async: true })
  async onOtpGenerated(payload: OtpGeneratedEvent) {
    await this.sendOtpMail(payload);
  }

  @OnEvent("auth.reset_password_requested", { async: true })
  async onPasswordResetRequested(payload: OtpGeneratedEvent) {
    await this.sendOtpMail(payload);
  }

  @OnEvent("organization.invite_created", { async: true })
  async onOrganizationInviteCreated(payload: OrganizationInviteCreatedEvent) {
    const subject = `You're invited to join ${payload.organizationName} on TalkUp`;

    const { html, text } = renderOtpEmail({
      heading: `Join ${payload.organizationName}`,
      preHeading: `${payload.organizationName} invited you to TalkUp as ${payload.role}. If this is unexpected, you can ignore this email.`,
      intro: "Use this organization code when creating your account:",
      code: payload.code,
      cta: payload.registerUrl
        ? {
            href: payload.registerUrl,
            label: "Create your account",
            helperText: `Or copy this link: ${payload.registerUrl}`,
          }
        : undefined,
      note: "Enter the code in the Organization code field of the TalkUp register page.",
      securityNote: OTP_STRINGS.en.securityNote,
      signoff: OTP_STRINGS.en.signoff,
    });

    try {
      await this.mailService.sendMail({
        to: payload.email,
        subject,
        html,
        text,
      });
    } catch (error) {
      this.logger.error(
        `Failed to dispatch invite email to ${payload.email}`,
        error instanceof Error ? error.stack : undefined,
      );
    }
  }

  private async sendOtpMail(payload: OtpGeneratedEvent) {
    if (
      payload.purpose === OtpPurpose.REGISTER &&
      payload?.registrationChannel === "organization" &&
      payload?.organizationName
    ) {
      // The self-serve org admin (F12) carries a username; invited members do
      // not. The admin gets a welcome email spelling out what was created and
      // the next steps; members get the "you've been invited" email.
      if (payload.adminUsername) {
        await this.sendOrganizationAdminSignupMail(payload);
      } else {
        await this.sendOrganizationInviteRegisterMail(payload);
      }
      return;
    }

    const language = payload.language ?? DEFAULT_LANGUAGE;
    const strings = OTP_STRINGS[language];
    const { subject, heading } = this.resolveTemplate(
      payload.purpose,
      payload.plainOtp,
      language,
    );

    const { html, text } = renderOtpEmail({
      heading,
      intro: strings.intro,
      code: payload.plainOtp,
      expiryMinutes: OTP_EXPIRY_MINUTES,
      securityNote: strings.securityNote,
      signoff: strings.signoff,
      language,
    });

    try {
      await this.mailService.sendMail({
        to: payload.email,
        subject,
        html,
        text,
      });
    } catch (error) {
      this.logger.error(
        `Failed to dispatch OTP email to ${payload.email}`,
        error instanceof Error ? error.stack : undefined,
      );
    }
  }

  /**
   * F12: welcome email for the person who self-serves a new organization and
   * becomes its admin. Unlike the member-invite email, this states what was
   * created (the org + their admin account), names the admin username, gives
   * the verification code, and lays out the next steps to manage the org.
   */
  private async sendOrganizationAdminSignupMail(payload: OtpGeneratedEvent) {
    const orgName = payload.organizationName ?? "";
    const adminUsername = payload.adminUsername ?? "";
    const subject = `${orgName} is ready on TalkUp — verify your admin email`;

    // The renderer owns all HTML/escaping and scheme-guards the CTA href to
    // http(s); we pass only raw data strings — never markup. The `note` renders
    // only when there is no valid CTA, so the next-steps also live in `intro`
    // (always rendered) to stay visible whether or not the verify link is set.
    const nextSteps = `Next steps: 1) Enter the code above on the TalkUp verify-email page to confirm ${payload.email}. 2) Sign in as ${adminUsername} to manage ${orgName} — invite members, manage roles, and review activity.`;

    const { html, text } = renderOtpEmail({
      heading: "Your organization is ready",
      preHeading: `Your organization ${orgName} has been created on TalkUp, along with its administrator account (username: ${adminUsername}). If you did not do this, you can ignore this email.`,
      intro: `Verify this admin email address with the code below to finish setting up. ${nextSteps}`,
      code: payload.plainOtp,
      expiryMinutes: OTP_EXPIRY_MINUTES,
      cta: payload.verifyUrl
        ? {
            href: payload.verifyUrl,
            label: "Verify admin email & continue",
            helperText: `Or copy this link: ${payload.verifyUrl}`,
          }
        : undefined,
      note: "Verify your email using the TalkUp sign-in flow on the website.",
      securityNote: OTP_STRINGS.en.securityNote,
      signoff: OTP_STRINGS.en.signoff,
    });

    try {
      await this.mailService.sendMail({
        to: payload.email,
        subject,
        html,
        text,
      });
    } catch (error) {
      this.logger.error(
        `Failed to dispatch org admin signup email to ${payload.email}`,
        error instanceof Error ? error.stack : undefined,
      );
    }
  }

  private async sendOrganizationInviteRegisterMail(payload: OtpGeneratedEvent) {
    const orgName = payload.organizationName ?? "";
    const subject = `Your TalkUp account — invited by ${orgName}`;

    // The renderer owns all HTML/escaping and scheme-guards the CTA href to
    // http(s); we pass only data. A missing/non-http verifyUrl falls back to
    // the `note` copy automatically. All strings here are raw — never markup.
    const { html, text } = renderOtpEmail({
      heading: "Confirm your email",
      preHeading: `The organization ${orgName} has created an account for you on TalkUp. If this is unexpected, you can ignore this email.`,
      intro:
        "Otherwise, verify your account and use the code below to get started:",
      code: payload.plainOtp,
      expiryMinutes: OTP_EXPIRY_MINUTES,
      cta: payload.verifyUrl
        ? {
            href: payload.verifyUrl,
            label: "Verify your account",
            helperText: `Or copy this link: ${payload.verifyUrl}`,
          }
        : undefined,
      note: "Verify your email using the TalkUp sign-in flow on the website.",
      securityNote: OTP_STRINGS.en.securityNote,
      signoff: OTP_STRINGS.en.signoff,
    });

    try {
      await this.mailService.sendMail({
        to: payload.email,
        subject,
        html,
        text,
      });
    } catch (error) {
      this.logger.error(
        `Failed to dispatch OTP email to ${payload.email}`,
        error instanceof Error ? error.stack : undefined,
      );
    }
  }

  private resolveTemplate(
    purpose: OtpPurpose,
    code: string,
    language: Language,
  ): {
    subject: string;
    heading: string;
  } {
    // Lead the subject with the code so it is visible in the inbox list and
    // notification preview (Railway-style), which lets the recipient read it
    // without opening the mail. The code is single-use and short-lived.
    const templates = OTP_STRINGS[language].templates;
    const template = templates[purpose] ?? templates.default;
    return { subject: template.subject(code), heading: template.heading };
  }
}
