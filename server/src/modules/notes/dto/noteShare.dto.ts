import { ApiProperty } from "@nestjs/swagger";

export class NoteShareDto {
  @ApiProperty({
    description:
      "Secret part of the address: the note is at `/shared-notes/<token>`.",
    example: "q3Zk0m1cJ8b2nYw7rT5vXhL9sPdE4aUgKfQoRi6MtNw",
  })
  token: string;
}

export class NoteShareStateDto {
  @ApiProperty({
    description: "The note's link, null while the note is not shared.",
    type: NoteShareDto,
    nullable: true,
  })
  share: NoteShareDto | null;
}

/** What the link shows: never who wrote the note, nor what it is tied to. */
export class SharedNoteDto {
  @ApiProperty({ description: "Title of the note." })
  title: string;

  @ApiProperty({
    description:
      "Content of the note, HTML as its author's editor saved it: to sanitize before showing it.",
  })
  content: string;

  @ApiProperty({ description: "Last change of the note.", type: Date })
  updated_at: Date;
}
