import {
  ArgumentsHost,
  BadRequestException,
  Catch,
  ExceptionFilter,
  HttpStatus,
  PayloadTooLargeException,
} from "@nestjs/common";

import { TALI_FILE_ERROR } from "./tali-attachment-reader";

/**
 * What Multer says, through Nest, when a request holds more files than allowed.
 * Nest drops Multer's error code and keeps only this text: a Multer upgrade
 * that rewords it would turn `file.too_many` into a plain 400 (the spec says so).
 */
const TOO_MANY_FILES = "Too many files";

/**
 * Multer refuses the whole request when one file is over 10 MB or there are
 * more than 3: those get the code of a refused file (`file.too_large`,
 * `file.too_many`), so the web shows the same message as for a row. Every
 * other 400 keeps Nest's own body.
 */
@Catch(PayloadTooLargeException, BadRequestException)
export class TaliUploadFilter implements ExceptionFilter {
  catch(
    exception: PayloadTooLargeException | BadRequestException,
    host: ArgumentsHost,
  ): void {
    const res = host.switchToHttp().getResponse();
    if (exception instanceof PayloadTooLargeException) {
      res.status(HttpStatus.PAYLOAD_TOO_LARGE).json({
        statusCode: HttpStatus.PAYLOAD_TOO_LARGE,
        code: TALI_FILE_ERROR.TOO_LARGE,
        message: "A file is over 10 MB.",
      });
      return;
    }
    if (exception.message === TOO_MANY_FILES) {
      res.status(HttpStatus.BAD_REQUEST).json({
        statusCode: HttpStatus.BAD_REQUEST,
        code: TALI_FILE_ERROR.TOO_MANY,
        message: "Send 3 files at most.",
      });
      return;
    }
    res.status(exception.getStatus()).json(exception.getResponse());
  }
}
