import { ApiProperty, ApiPropertyOptional, ApiSchema } from "@nestjs/swagger";

import {
  TaliAttachmentKind,
  TaliAttachmentReadBy,
} from "@entities/taliAttachment.entity";

import { TALI_FILE_ERROR } from "../attachments/tali-attachment-reader";
import { TALI_ATTACHMENT_MAX_CHARS } from "../tali.config";

const UUID_EXAMPLE = "019ac5a6-ada7-7a96-9a38-23819f37ab90";

@ApiSchema({
  name: "TaliAttachmentDto",
  description:
    "A file Tali read: only what was read from it is kept, never the file.",
})
export class AttachmentDto {
  @ApiProperty({ example: UUID_EXAMPLE })
  attachmentId: string;

  @ApiProperty({ enum: TaliAttachmentKind })
  kind: TaliAttachmentKind;

  @ApiProperty({
    description: "The file's name, cleaned.",
    example: "Grille_entretien_technique.pdf",
  })
  fileName: string;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: "Pages of a PDF; null for an image.",
    example: 4,
  })
  pages: number | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      "Pages read, when fewer than `pages`: a scan is read by OCR on its first 3 pages only. Null when every page was read.",
    example: null,
  })
  pagesRead: number | null;

  @ApiProperty({
    enum: TaliAttachmentReadBy,
    description:
      "`text`: the PDF's text. `ocr`: its text read locally from the pixels (a scan, or an image the vision model did not describe). `vision`: the image described by the vision model.",
  })
  readBy: TaliAttachmentReadBy;

  @ApiProperty({
    description: `True when the text was cut at ${TALI_ATTACHMENT_MAX_CHARS} characters.`,
    example: false,
  })
  truncated: boolean;
}

@ApiSchema({
  name: "TaliAttachmentUploadItemDto",
  description: "What became of one uploaded file.",
})
export class AttachmentUploadItemDto {
  @ApiProperty({
    description: "The file's name, cleaned.",
    example: "Grille_entretien_technique.pdf",
  })
  fileName: string;

  @ApiProperty({ enum: ["ready", "failed"] })
  status: "ready" | "failed";

  @ApiPropertyOptional({
    enum: Object.values(TALI_FILE_ERROR),
    description:
      "`failed` only: `file.too_large` (over 10 MB), `file.type_unsupported` (not a PDF, PNG, JPEG or WEBP, whatever its name), `pdf.too_many_pages` (over 20 pages), `file.unreadable` (nothing could be read, or reading took over 30 s), `image.unreadable` (neither the vision model nor OCR read the image), `image.too_large` (over 50 million pixels, from its header).",
  })
  errorCode?: string;

  @ApiPropertyOptional({
    type: AttachmentDto,
    description: "`ready` only: the file, to send with a message.",
  })
  attachment?: AttachmentDto;
}

@ApiSchema({
  name: "TaliAttachmentUploadDto",
  description:
    "One row per file, in the order sent. A refused file does not block the others, and is not kept.",
})
export class AttachmentUploadDto {
  @ApiProperty({ type: [AttachmentUploadItemDto] })
  items: AttachmentUploadItemDto[];
}
