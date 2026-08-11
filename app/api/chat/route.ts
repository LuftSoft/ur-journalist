import { streamText } from "ai";
import { z } from "zod";
import { model, providerCallOptions, TOKEN_CAPS } from "@/lib/ai/provider";
import { CHAT_SYSTEM_PROMPT } from "@/lib/chat/knowledge";
import { chatGuard, rateLimitHeaders } from "@/lib/guard";

export const runtime = "nodejs";
export const maxDuration = 30;

/** Older turns are dropped, not summarised — a support widget has no use for
 *  a long memory, and unbounded history is an unbounded bill. */
const MAX_TURNS = 6;

const ChatRequestSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().trim().min(1).max(1000),
      }),
    )
    .min(1)
    .max(40),
});

export async function POST(req: Request) {
  const checked = await chatGuard(req, ChatRequestSchema);
  if (!checked.ok) return checked.response;

  const messages = checked.data.messages.slice(-MAX_TURNS * 2);

  const result = streamText({
    model: model("fast"),
    system: CHAT_SYSTEM_PROMPT,
    messages,
    maxOutputTokens: TOKEN_CAPS.chat,
    temperature: 0.3,
    providerOptions: providerCallOptions(),
  });

  return result.toTextStreamResponse({
    headers: rateLimitHeaders(checked.rate),
  });
}
