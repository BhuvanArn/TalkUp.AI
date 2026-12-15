import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { UsePipes } from "@nestjs/common/decorators/core/use-pipes.decorator";
import { Throttle, ThrottlerGuard } from "@nestjs/throttler";
import { FileFieldsInterceptor } from "@nestjs/platform-express";
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConsumes,
  ApiExtraModels,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiPayloadTooLargeResponse,
  ApiTags,
  ApiUnauthorizedResponse,
  getSchemaPath,
} from "@nestjs/swagger";

import { AccessTokenGuard } from "@common/guards/accessToken.guard";
import { PostValidationPipe } from "@common/pipes/PostValidationPipe";
import { CurrentUser } from "@common/decorators/currentUser.decorator";
import { user } from "@entities/user.entity";
import {
  MAX_PDF_UPLOAD_BYTES,
  UploadedPdf,
  pdfFileFilter,
} from "@common/utils/pdfExtraction";

import { ApplicationsService } from "./applications.service";
import { CreateApplicationDto } from "./dto/createApplication.dto";
import { UpdateApplicationStatusDto } from "./dto/updateApplicationStatus.dto";
import { GetApplicationDto } from "./dto/getApplication.dto";
import { GetRoadmapDto } from "./dto/getRoadmap.dto";

@ApiTags("Applications")
@ApiExtraModels(CreateApplicationDto)
@UseGuards(AccessTokenGuard)
@Controller("applications")
export class ApplicationsController {
  constructor(private readonly applicationsService: ApplicationsService) {}

  @ApiOperation({
    summary:
      "Create an application from a job offer (link, pasted text or PDF) and a CV (new PDF or the saved one)",
    description:
      "The offer is read first, then the CV; nothing is written unless both succeed. A new CV is saved to the profile only with saveCv=true. 400s raised while reading the inputs carry a `field` (offer | cv) naming the input at fault; the upload checks (declared file type, size) run before and answer without it. A PDF without a text layer (a scan, a photo) is read by OCR, on its first 3 pages, in French and English. Pasted offer text is cleaned (control and invisible characters removed, spaces normalized) and goes the same way as a PDF's text: read by the LLM, never stored, no dedup.",
  })
  @ApiConsumes("application/json", "multipart/form-data")
  @ApiBody({
    schema: {
      allOf: [
        { $ref: getSchemaPath(CreateApplicationDto) },
        {
          type: "object",
          properties: {
            offer: {
              type: "string",
              format: "binary",
              description:
                "Job offer PDF (multipart only), instead of url or offerText",
            },
            cv: {
              type: "string",
              format: "binary",
              description:
                "CV PDF for this analysis (multipart only); without it the saved profile CV is used",
            },
          },
        },
      ],
    },
  })
  @ApiOkResponse({
    description: "The created application",
    type: GetApplicationDto,
  })
  @ApiBadRequestResponse({
    description:
      "Offer missing, given more than one way, invalid, blocked, unreadable even by OCR, or its pasted text under 80 characters once cleaned (field: offer); offerText over 15000 characters (no field); CV unreadable, even by OCR (field: cv); a file whose declared type is not PDF (no field); an empty or malformed field (no field: omit empty fields)",
  })
  @ApiPayloadTooLargeResponse({ description: "A file is over 5 MB" })
  @ApiUnauthorizedResponse()
  @UsePipes(new PostValidationPipe())
  // The class-level AccessTokenGuard runs before this route guard, so req.userId
  // is set; ThrottlerGuard makes the @Throttle actually fire (keyed per-user).
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: "offer", maxCount: 1 },
        { name: "cv", maxCount: 1 },
      ],
      {
        // Two files and a few text fields at most: bounds the multipart parsing.
        limits: { fileSize: MAX_PDF_UPLOAD_BYTES, files: 2, fields: 10 },
        fileFilter: pdfFileFilter,
      },
    ),
  )
  @Post()
  async create(
    @CurrentUser() user: user,
    @Body() dto: CreateApplicationDto,
    @UploadedFiles() files?: { offer?: UploadedPdf[]; cv?: UploadedPdf[] },
  ): Promise<GetApplicationDto> {
    const row = await this.applicationsService.create(user.user_id, {
      url: dto.url,
      offerText: dto.offerText,
      offerPdf: files?.offer?.[0],
      cvPdf: files?.cv?.[0],
      saveCv: dto.saveCv === true || dto.saveCv === "true",
      interviewAt: dto.interviewAt,
    });
    return GetApplicationDto.fromEntity(
      row,
      this.applicationsService.matchScoreStatus(row),
    );
  }

  @ApiOperation({ summary: "List the current user's applications" })
  @ApiOkResponse({ type: [GetApplicationDto] })
  @ApiUnauthorizedResponse()
  @Get()
  async list(@CurrentUser() user: user): Promise<GetApplicationDto[]> {
    const rows = await this.applicationsService.listForUser(user.user_id);
    return rows.map((row) =>
      GetApplicationDto.fromEntity(
        row,
        this.applicationsService.matchScoreStatus(row),
      ),
    );
  }

  @ApiOperation({
    summary:
      "Update an application's tracking status, interview date and/or custom name",
  })
  @ApiOkResponse({
    description: "The updated application",
    type: GetApplicationDto,
  })
  @ApiBadRequestResponse({
    description:
      "Invalid status or interviewAt, or customName not a string or over 120 characters",
  })
  @ApiNotFoundResponse({ description: "Application not found" })
  @ApiUnauthorizedResponse()
  @UsePipes(new PostValidationPipe())
  @Patch(":id")
  async updateStatus(
    @CurrentUser() user: user,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateApplicationStatusDto,
  ): Promise<GetApplicationDto> {
    const row = await this.applicationsService.updateApplication(
      user.user_id,
      id,
      {
        status: dto.status,
        interviewAt: dto.interviewAt,
        customName: dto.customName,
      },
    );
    return GetApplicationDto.fromEntity(
      row,
      this.applicationsService.matchScoreStatus(row),
    );
  }

  @ApiOperation({ summary: "Delete an application" })
  @ApiNoContentResponse({ description: "Application deleted" })
  @ApiNotFoundResponse({ description: "Application not found" })
  @ApiUnauthorizedResponse()
  @Delete(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeOne(
    @CurrentUser() user: user,
    @Param("id", new ParseUUIDPipe()) id: string,
  ): Promise<void> {
    await this.applicationsService.remove(user.user_id, id);
  }

  @ApiOperation({
    summary:
      "Get the preparation roadmap (generated in the background after creation; generated here if still missing, then cached)",
  })
  @ApiOkResponse({ description: "The roadmap", type: GetRoadmapDto })
  @ApiNotFoundResponse({ description: "Application not found" })
  @ApiUnauthorizedResponse()
  // A cache-miss GET reaches the same Groq generation as regenerate, so it needs
  // its own limit — otherwise spamming GET on an uncached row bypasses the
  // regenerate throttle. The service also coalesces concurrent same-row misses
  // onto one call; this bounds the sustained rate. Route-level guard because the
  // app has no global ThrottlerGuard (@Throttle alone would be a no-op here).
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Get(":id/roadmap")
  async getRoadmap(
    @CurrentUser() user: user,
    @Param("id", new ParseUUIDPipe()) id: string,
  ): Promise<GetRoadmapDto> {
    const roadmap = await this.applicationsService.getRoadmap(user.user_id, id);
    return GetRoadmapDto.fromExtraction(roadmap);
  }

  @ApiOperation({
    summary: "Force-regenerate the preparation roadmap (rate-limited)",
  })
  @ApiOkResponse({
    description: "The regenerated roadmap",
    type: GetRoadmapDto,
  })
  @ApiNotFoundResponse({ description: "Application not found" })
  @ApiUnauthorizedResponse()
  // Route-level guard ADDS to the class-level AccessTokenGuard. @Throttle
  // alone would be a no-op on this controller (no global ThrottlerGuard) —
  // an unthrottled LLM endpoint means unbounded Groq spend. The limit is keyed
  // per-IP (app-wide ThrottlerModule.getTracker uses req.ip), so co-located
  // users behind one NAT share the budget — acceptable for a cost ceiling.
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post(":id/roadmap/regenerate")
  @HttpCode(HttpStatus.OK)
  async regenerateRoadmap(
    @CurrentUser() user: user,
    @Param("id", new ParseUUIDPipe()) id: string,
  ): Promise<GetRoadmapDto> {
    const roadmap = await this.applicationsService.regenerateRoadmap(
      user.user_id,
      id,
    );
    return GetRoadmapDto.fromExtraction(roadmap);
  }
}
