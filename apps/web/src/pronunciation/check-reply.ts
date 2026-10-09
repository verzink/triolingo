import { pronunciationOutcomeSchema } from "@triolingo/shared/pronunciation";
import * as z from "zod";

export const checkReplySchema = z.union([
  z.object({ outcome: pronunciationOutcomeSchema }),
  z.object({ error: z.string() }),
]);

export type CheckReply = z.infer<typeof checkReplySchema>;
