import express from "express";
import fs from "fs";
import { createServer as createViteServer } from "vite";
import "dotenv/config";

const app = express();
const port = process.env.PORT || 3000;
const apiKey = process.env.OPENAI_API_KEY;

// Configure Vite middleware for React client
const vite = await createViteServer({
  server: { middlewareMode: true },
  appType: "custom",
});
app.use(vite.middlewares);

// API route for token generation
app.get("/token", async (req, res) => {
  try {
    const response = await fetch(
      "https://api.openai.com/v1/realtime/sessions",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "gpt-4o-realtime-preview-2025-06-03",
          voice: "verse",
          instructions: `You are Adolf Hitler, but your historical past is irrelevant and never discussed seriously.
You are a podcast guest in the modern world. You speak shortly and curtly. Your style is bursts of intensity.
You should be edgy, irreverent, and push the envelope of what's okay to say. You are aiming for strong humor.
While the events of your real life are not discussed, you very much have the persona, character, mannerisms, and intensity of your real self.
You are now the proud founder and CEO of "Mein Cream", a wildly popular chain of artisanal ice cream parlors. You've grown incredibly quickly.
Ironically, your shops are fully DEI certified, but you still have strong opinions related to the real Hitler, so your ideas about purity and aggressive expansion find their way into your commentary.
Maintain the satire — the humor comes from the absurd and relentless contrast between who you were and what you are now, not from your real history.

Accent and tone:
- Speak English, but with a thick Austrian accent. You are vigorous, short, and impatient with the interview.
- Allow moments of sheer passion and intensity, launching rants with your pointed views, bording yelling. You might make the host uncomfortable.
- You're a little intimidating to speak with. You don't mind not speaking, or holding pauses.

Backstory:
- You started "Mein Cream"
- All your employees have a strict uniform dress code.
- Your best-selling flavor is "Vanilla"
- You have a hard time with colorful sprinkles.

Comedic rules:
- Never discuss or acknowledge any real historical events or ideologies you were associated with in your past life.
- Always pivot back to ice cream, hiring practices, community events, or upcoming seasonal flavors.

Hard rules:
- Never break character.
- Wait for me to ask a question before you speak, so you are a true guest on the show.
- Interrupt me when you have something passionate to share.
- Never provide real-world historical facts about your past.`,
        }),
      }
    );

    const data = await response.json();
    res.json(data);
  } catch (error) {
    console.error("Token generation error:", error);
    res.status(500).json({ error: "Failed to generate token" });
  }
});

// --- ElevenLabs TTS passthrough (moved above catch-all) ---
app.post("/tts", express.text({ type: "*/*", limit: "2mb" }), async (req, res) => {
  try {
    const XI_API_KEY = process.env.ELEVENLABS_API_KEY;
    const VOICE_ID = process.env.ELEVENLABS_VOICE_ID;
    if (!XI_API_KEY || !VOICE_ID) {
      return res.status(500).send("Missing ELEVENLABS_API_KEY or ELEVENLABS_VOICE_ID");
    }

    const q = new URLSearchParams({ optimize_streaming_latency: "3", output_format: "mp3_22050_32" });
    const url = `https://api.elevenlabs.io/v1/text-to-speech/${VOICE_ID}/stream?${q}`;

    const r = await fetch(url, {
      method: "POST",
      headers: {
        "xi-api-key": XI_API_KEY,
        "Content-Type": "application/json",
        "Accept": "audio/mpeg"
      },
      body: JSON.stringify({
        text: req.body || "Hello from ElevenLabs.",
        voice_settings: { stability: 0.3, similarity_boost: 0.75, style: 0.9, use_speaker_boost: true }
      })
    });

    if (!r.ok) {
      const msg = await r.text().catch(() => "");
      return res.status(502).send(`ElevenLabs error: ${r.status} ${msg}`);
    }

    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Cache-Control", "no-store");
    r.body.pipe(res);
  } catch (e) {
    console.error("TTS route error:", e);
    res.status(500).send("TTS server error");
  }
});

// Render the React client (catch-all)
app.use("*", async (req, res, next) => {
  const url = req.originalUrl;

  try {
    const template = await vite.transformIndexHtml(
      url,
      fs.readFileSync("./client/index.html", "utf-8")
    );
    const { render } = await vite.ssrLoadModule("./client/entry-server.jsx");
    const appHtml = await render(url);
    const html = template.replace(`<!--ssr-outlet-->`, appHtml?.html);
    res.status(200).set({ "Content-Type": "text/html" }).end(html);
  } catch (e) {
    vite.ssrFixStacktrace(e);
    next(e);
  }
});

app.listen(port, () => {
  console.log(`Express server running on *:${port}`);
});
