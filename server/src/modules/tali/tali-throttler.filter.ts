import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpStatus,
} from "@nestjs/common";
import { ThrottlerException } from "@nestjs/throttler";

import { TALI_ERROR } from "./tali.errors";

/** Gives the throttler's 429 the Tali error body, `{statusCode, code, message}`. */
@Catch(ThrottlerException)
export class TaliThrottlerFilter implements ExceptionFilter {
  catch(_exception: ThrottlerException, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse();
    res.status(HttpStatus.TOO_MANY_REQUESTS).json({
      statusCode: HttpStatus.TOO_MANY_REQUESTS,
      code: TALI_ERROR.RATE_LIMITED,
      message: "Too many requests.",
    });
  }
}
