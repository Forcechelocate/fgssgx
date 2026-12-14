// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
import { handleVideoCreate } from "@/sse/handlers/videoGeneration.js";

export async function OPTIONS() {
  return new Response(null, {
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "*",
    },
  });
}

/** POST /v1/videos/extensions - async video extension (xAI Grok Imagine) */
export async function POST(request) {
  return await handleVideoCreate(request, "extensions");
}
