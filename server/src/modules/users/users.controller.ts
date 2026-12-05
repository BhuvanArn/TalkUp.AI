import {
  Body,
  Controller,
  UploadedFile,
  UseInterceptors,
  UseGuards,
  Post,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
} from "@nestjs/common";
import { UsePipes } from "@nestjs/common/decorators/core/use-pipes.decorator";
import { Throttle, ThrottlerGuard } from "@nestjs/throttler";
import { FileInterceptor } from "@nestjs/platform-express";

import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";

import { AccessTokenGuard } from "@common/guards/accessToken.guard";
import { PostValidationPipe } from "@common/pipes/PostValidationPipe";
import { CurrentUser } from "@common/decorators/currentUser.decorator";

import { user } from "@entities/user.entity";

import { UploadedPdf, pdfFileFilter } from "@common/utils/pdfExtraction";

import { GetCvStatusDto } from "./dto/getCvStatus.dto";
import { UpdateProfileDto } from "./dto/updateProfile.dto";
import { UsersService } from "./users.service";

@ApiTags("Users")
@Controller("users")
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @ApiOkResponse({ description: "Current user profile" })
  @ApiUnauthorizedResponse()
  @UseGuards(AccessTokenGuard)
  @Get("me")
  async getMe(@CurrentUser() user: user) {
    return this.usersService.getProfile(user);
  }

  @ApiOkResponse({ description: "Updated profile" })
  @ApiUnauthorizedResponse()
  @ApiConflictResponse({
    description: "Phone number already in use by another account",
  })
  @UseGuards(AccessTokenGuard)
  @UsePipes(new PostValidationPipe())
  @Patch("me")
  @HttpCode(HttpStatus.OK)
  async patchMe(@CurrentUser() user: user, @Body() body: UpdateProfileDto) {
    return this.usersService.updateProfile(user, body);
  }

  @ApiOkResponse({ description: "Account deleted" })
  @ApiUnauthorizedResponse()
  @UseGuards(AccessTokenGuard)
  @Delete("me")
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteMe(@CurrentUser() user: user): Promise<void> {
    await this.usersService.deleteAccount(user);
  }

  @ApiOperation({
    summary: "Tell whether a CV is saved on the profile, and since when",
  })
  @ApiOkResponse({ type: GetCvStatusDto })
  @ApiUnauthorizedResponse()
  @UseGuards(AccessTokenGuard)
  @Get("me/cv")
  async getMyCvStatus(@CurrentUser() user: user): Promise<GetCvStatusDto> {
    return this.usersService.getCvStatus(user.user_id);
  }

  @ApiOperation({
    summary: "Upload a CV PDF and extract structured profile info",
    description:
      "A PDF without a text layer (a scan, a photo) is read by OCR, on its first 3 pages, in French and English.",
  })
  @ApiOkResponse({
    description: "The CV has successfully uploaded",
    type: String,
  })
  @ApiBadRequestResponse({
    description:
      "Invalid request data in body (e.g., missing file or incorrect format), or a CV unreadable even by OCR",
  })
  @ApiUnauthorizedResponse()
  @UsePipes(new PostValidationPipe())
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @UseInterceptors(
    FileInterceptor("file", {
      limits: { fileSize: 10 * 1024 * 1024 },
      fileFilter: pdfFileFilter,
    }),
  )
  // AccessTokenGuard first (populates req.userId), then ThrottlerGuard so the
  // @Throttle above is actually enforced and keyed per-user.
  @UseGuards(AccessTokenGuard, ThrottlerGuard)
  @Post("uploadCV")
  async uploadCV(
    @CurrentUser() user: user,
    @UploadedFile() file?: UploadedPdf,
  ): Promise<{ message: string }> {
    return this.usersService.uploadCV(user.user_id, file);
  }
}
