import * as z from "zod";
import { turnTriggerSchema } from "./session";

const learnerTurnSchema = z.object({
  text: z.string().trim().min(1),
  atMs: z.number().int().nonnegative(),
  startMs: z.number().int().nonnegative(),
  endMs: z.number().int().nonnegative(),
  trigger: turnTriggerSchema,
});

export const replyRequestSchema = z.object({
  learnerTurns: z.array(learnerTurnSchema),
  wrapUp: z.boolean().default(false),
});

export const interruptRequestSchema = z.object({ spokenText: z.string().trim() });

export const replyEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("delta"), text: z.string() }),
  z.object({ type: z.literal("done"), turnId: z.number().int(), text: z.string() }),
  z.object({ type: z.literal("error"), message: z.string() }),
]);

export type LearnerTurn = z.infer<typeof learnerTurnSchema>;
export type ReplyRequest = z.infer<typeof replyRequestSchema>;
export type InterruptRequest = z.infer<typeof interruptRequestSchema>;
export type ReplyEvent = z.infer<typeof replyEventSchema>;
