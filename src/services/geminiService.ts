import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

export async function generatePotionDescription(materials: string[], spell: string) {
  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: `Generate a short, mystical description (in Chinese) for a magical potion created using these materials: ${materials.join(", ")} and the spell: ${spell}. The tone should be like Harry Potter. Max 50 words.`,
    });
    return response.text || "一瓶充满神秘力量的魔药，散发着不可思议的光芒。";
  } catch (error) {
    console.error("Error generating description:", error);
    return "这瓶魔药在坩埚中翻滚，散发着古老而强大的气息。";
  }
}
