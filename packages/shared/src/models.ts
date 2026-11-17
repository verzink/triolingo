import * as z from "zod";

export const partnerModelIds = ["gpt-6-astra", "claude-sonnet-5-5"] as const;

export type PartnerModelId = (typeof partnerModelIds)[number];

export const partnerModels: Record<PartnerModelId, { name: string; blurb: string }> = {
  "gpt-6-astra": { name: "GPT-6 Astra", blurb: "Optimal" },
  "claude-sonnet-5-5": { name: "Claude Sonnet 5.5", blurb: "Fastest" },
};

export const defaultPartnerModel: PartnerModelId = "claude-sonnet-5-5";

export const partnerModelSchema = z.enum(partnerModelIds);

// Settings and conversations saved before a model left the app still have to load.
export const savedPartnerModelSchema = partnerModelSchema.catch(defaultPartnerModel);

export function effectivePartnerModel(
  chosen: PartnerModelId,
  available: Record<PartnerModelId, boolean>,
): PartnerModelId {
  return [chosen, defaultPartnerModel, ...partnerModelIds].find((id) => available[id]) ?? chosen;
}
