import { ApiSchema } from "@nestjs/swagger";

import { TaliTimeZoneDto } from "./timeZone.dto";

@ApiSchema({
  name: "RegenerateTaliDto",
  description:
    "Answer the last message again. The body is optional: only the user's time zone.",
})
export class RegenerateDto extends TaliTimeZoneDto {}
