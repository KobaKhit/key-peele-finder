export const prerender = false;

import type { APIRoute } from "astro";
import { streamConcierge, toSseChunk } from "../../lib/conciergeCore";
import { checkRateLimit, clientIp } from "../../lib/rateLimit";

const MAX_QUESTION = 500;
const MAX_HISTORY = 12;
const MAX_HISTORY_TEXT = 800;
const MAX_CAST = 8;

function jsonError(status: number, error: string, extra?: Record<string, unknown>) {
  return new Response(JSON.stringify({ error, ...extra }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export const POST: APIRoute = async ({ request }) => {
  const apiKey = import.meta.env.OPENROUTER_API_KEY || process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    return jsonError(500, "OPENROUTER_API_KEY is not set");
  }

  const ip = clientIp(request);
  const retryAfter = checkRateLimit(`concierge:${ip}`, { limit: 20, windowMs: 60_000 });
  if (retryAfter != null) {
    return new Response(
      JSON.stringify({
        error: "Too many requests — slow down a bit and try again.",
        retryAfter,
      }),
      {
        status: 429,
        headers: {
          "Content-Type": "application/json",
          "Retry-After": String(retryAfter),
        },
      },
    );
  }

  try {
    const body = await request.json();
    const questionRaw = body?.question;
    if (!questionRaw || typeof questionRaw !== "string") {
      return jsonError(400, "Missing question");
    }

    const question = questionRaw.trim().slice(0, MAX_QUESTION);
    if (!question) {
      return jsonError(400, "Missing question");
    }

    const characters = body?.characters !== false;

    const cast = Array.isArray(body?.cast)
      ? body.cast.slice(0, MAX_CAST).filter(
          (c: unknown) => c && typeof c === "object" && typeof (c as { name?: unknown }).name === "string",
        )
      : undefined;

    const history = Array.isArray(body?.history)
      ? body.history
          .slice(-MAX_HISTORY)
          .map((h: unknown) => {
            if (!h || typeof h !== "object") return null;
            const role = (h as { role?: unknown }).role;
            const text = (h as { text?: unknown }).text;
            if ((role !== "user" && role !== "assistant") || typeof text !== "string") {
              return null;
            }
            return { role, text: text.trim().slice(0, MAX_HISTORY_TEXT) };
          })
          .filter(Boolean)
      : undefined;

    const encoder = new TextEncoder();

    const stream = new ReadableStream({
      async start(controller) {
        try {
          for await (const event of streamConcierge(question, apiKey, {
            characters,
            cast,
            history,
          })) {
            controller.enqueue(encoder.encode(toSseChunk(event)));
          }
        } catch (e) {
          const message = e instanceof Error ? e.message : "Unknown error";
          controller.enqueue(
            encoder.encode(toSseChunk({ type: "error", message })),
          );
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (e) {
    const detail = e instanceof Error ? e.message : "Unknown error";
    console.error("Concierge API error:", e);
    return jsonError(500, "Internal server error", { detail });
  }
};
