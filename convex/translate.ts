import { v } from "convex/values";
import { action } from "./_generated/server";
import { translateTextsBatch } from "./lib/translate";

export const translateDescriptions = action({
  args: {
    targetLang: v.union(v.literal("pt"), v.literal("es"), v.literal("fr")),
    items: v.array(
      v.object({
        key: v.string(),
        text: v.string(),
      }),
    ),
  },
  returns: v.object({
    translations: v.array(
      v.object({
        key: v.string(),
        translatedText: v.string(),
        translated: v.boolean(),
      }),
    ),
    partial: v.boolean(),
  }),
  handler: async (_ctx, args) => {
    const apiKey = process.env.GOOGLE_TRANSLATE_API_KEY;
    return await translateTextsBatch({
      targetLang: args.targetLang,
      items: args.items,
      apiKey,
    });
  },
});
