import { BadRequestException, Logger } from "@nestjs/common";

import {
  CV_LOW_QUALITY_MESSAGE,
  CV_UNREADABLE_PDF_MESSAGE,
  CvExtraction,
  MAX_LLM_INPUT_CHARS,
  MIN_CV_EXTRACTABLE_TEXT_CHARS,
  extractWithGroq,
  isCvExtractionEmpty,
} from "./groqExtraction";

// `pdf-parse-debugging-disabled` is an untyped CommonJS module whose entire
// export IS the parse function (`module.exports = Pdf`). With `esModuleInterop`
// off (see server/tsconfig.json) a default import compiles to `.default`, which
// is undefined at runtime, so we bind the CJS export directly via `require` and
// give it a local call signature.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const pdfParse: (
  buffer: Buffer,
) => Promise<{ text: string }> = require("pdf-parse-debugging-disabled");

/** Minimal shape of the multer file we consume (avoids depending on the global
 * Express.Multer namespace, which is not in this project's tsconfig `types`). */
export interface UploadedPdf {
  buffer: Buffer;
}

/** Largest PDF the CV-analysis flow accepts (CV and offer), in bytes. */
export const MAX_PDF_UPLOAD_BYTES = 5 * 1024 * 1024;

/** Mimetypes a PDF upload may arrive with. Browsers don't always report
 * `application/pdf`: drag-and-drop and some OSes send `octet-stream` or an
 * empty type for a valid PDF. Real PDF-ness is checked when the buffer parses. */
const PDF_MIMETYPES = [
  "application/pdf",
  "application/octet-stream",
  "application/x-pdf",
  "",
];

/** Multer `fileFilter` that accepts PDFs by mimetype or `.pdf` name. */
export function pdfFileFilter(
  _req: unknown,
  file: { mimetype: string; originalname?: string },
  cb: (error: Error | null, accept: boolean) => void,
): void {
  const hasPdfExtension = file.originalname?.toLowerCase().endsWith(".pdf");
  if (PDF_MIMETYPES.includes(file.mimetype) || hasPdfExtension) {
    cb(null, true);
  } else {
    cb(new BadRequestException("Only PDF files are accepted"), false);
  }
}

/**
 * Returns the trimmed text of a PDF. A buffer that is not a PDF (the upload
 * filter accepts by extension, so one can get here) becomes a clean 400.
 */
export async function extractPdfText(
  file: UploadedPdf,
  logger: Logger,
): Promise<string> {
  try {
    const { text } = await pdfParse(file.buffer);
    return (text ?? "").trim();
  } catch (error) {
    // Most failures are a non-PDF upload, but a genuine library fault lands
    // here too: log it so it stays visible instead of a silent 400.
    logger.warn(`pdfParse failed: ${error}`);
    throw new BadRequestException(
      "The file is not a valid PDF or could not be parsed.",
    );
  }
}

function buildCvPrompt(cvText: string): string {
  return `You are a specialized CV analysis assistant. Analyze the following text extracted from a CV and return ONLY a valid JSON object (no markdown, no backticks, no comments) with exactly this structure:
      {
        "desired_job": "string or null",
        "resume": "string or null - candidate profile/summary",
        "experiences": [
          {
            "company": "string",
            "title": "string",
            "description": "string",
            "duration": "string"
          }
        ],
        "education": [
          {
            "degree": "string",
            "school_name": "string",
            "duration": "string"
          }
        ],
        "technical_skills": ["string"],
        "languages": [
          {
            "language": "string",
            "level": "string"
          }
        ]
      }

      Rules:
      - Always return valid JSON, even if the CV is incomplete or poorly formatted
      - Use null for missing fields
      - Use an empty array [] if no entries are found for a list field
      - Extract all experiences, education, skills and languages you can find
      - For durations, keep the original format from the CV (e.g. "Jan 2022 - Mar 2024")

      CV text:
      ${cvText}`;
}

/** A CV extraction with every field present (defaults applied). */
export type NormalizedCv = Required<CvExtraction>;

/**
 * Reads a CV PDF and asks the LLM for its structured content. Throws a 400
 * when the PDF has no usable text or the model finds nothing in it. Does not
 * persist anything: callers decide whether the CV goes to the profile.
 */
export async function extractCvFromPdf(
  file: UploadedPdf,
  logger: Logger,
  userId: string,
): Promise<NormalizedCv> {
  const text = await extractPdfText(file, logger);
  if (text.length < MIN_CV_EXTRACTABLE_TEXT_CHARS) {
    logger.warn(
      `CV extraction: insufficient extractable text (${text.length} chars) for user ${userId}`,
    );
    throw new BadRequestException(CV_UNREADABLE_PDF_MESSAGE);
  }

  const data = await extractWithGroq<CvExtraction>(
    buildCvPrompt(text.substring(0, MAX_LLM_INPUT_CHARS)),
  );

  if (isCvExtractionEmpty(data)) {
    logger.warn(
      `CV extraction: Groq returned an empty CV for user ${userId} (${text.length} chars of source text)`,
    );
    throw new BadRequestException(CV_LOW_QUALITY_MESSAGE);
  }

  return {
    desired_job: data.desired_job ?? null,
    resume: data.resume ?? null,
    experiences: data.experiences ?? [],
    education: data.education ?? [],
    technical_skills: data.technical_skills ?? [],
    languages: data.languages ?? [],
  };
}
