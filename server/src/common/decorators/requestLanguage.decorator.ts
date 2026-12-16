import { createParamDecorator, ExecutionContext } from "@nestjs/common";

import { Language, parseAcceptLanguage } from "@common/i18n/language";

// exported for testability
export function requestLanguageParamFactory(
  _data: unknown,
  ctx: ExecutionContext,
): Language {
  const req = ctx.switchToHttp().getRequest();
  const header = req.headers?.["accept-language"];
  return parseAcceptLanguage(Array.isArray(header) ? header[0] : header);
}

/**
 * The language the user reads the app in, from `Accept-Language` (the web
 * sends its interface language). For text the server writes for the user:
 * emails, AI-generated content.
 */
export const RequestLanguage = createParamDecorator(
  requestLanguageParamFactory,
);
