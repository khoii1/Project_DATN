export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const { provider, apiKey, model, systemInstruction, userPrompt, jsonMode, temperature } = req.body || {};

    if (!apiKey || !userPrompt) {
      return res.status(400).json({ error: "Missing apiKey or userPrompt" });
    }

    if (provider === "groq") {
      const upstream = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: model || "llama-3.3-70b-versatile",
          temperature: typeof temperature === "number" ? temperature : 0.3,
          max_tokens: 500,
          ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
          messages: [
            { role: "system", content: systemInstruction || "" },
            { role: "user", content: userPrompt },
          ],
        }),
      });
      const text = await upstream.text();
      res.status(upstream.status).setHeader("Content-Type", "application/json");
      return res.send(text);
    }

    if (provider === "gemini") {
      const safeModel = String(model || "gemini-2.5-flash-lite").replace(/[^a-zA-Z0-9._-]/g, "");
      const generationConfig = {
        temperature: typeof temperature === "number" ? temperature : 0.3,
        maxOutputTokens: 500,
        ...(jsonMode ? { responseMimeType: "application/json" } : {}),
        ...(safeModel.includes("2.5") ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
      };
      const isVertexExpress = String(apiKey).startsWith("AQ.");
      const endpoint = isVertexExpress
        ? `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodeURIComponent(safeModel)}:generateContent?key=${encodeURIComponent(apiKey)}`
        : `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(safeModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const upstream = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction || "" }] },
          contents: [{ role: "user", parts: [{ text: userPrompt }] }],
          generationConfig,
        }),
      });
      const text = await upstream.text();
      res.status(upstream.status).setHeader("Content-Type", "application/json");
      return res.send(text);
    }

    return res.status(400).json({ error: "Unsupported provider" });
  } catch (err) {
    return res.status(502).json({ error: String(err?.message || err) });
  }
}
