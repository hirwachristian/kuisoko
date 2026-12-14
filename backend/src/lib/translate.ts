/** Free machine translation via MyMemory */
export async function translateToKinyarwanda(text: string): Promise<string | null> {
  const trimmed = text.trim();
  if (!trimmed) return null;
  try {
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(trimmed)}&langpair=en|rw`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = (await res.json()) as { responseData?: { translatedText?: string } };
    const translated = data.responseData?.translatedText?.trim();
    // MyMemory echoes the input back when it can't actually translate a pair
    if (!translated || translated.toLowerCase() === trimmed.toLowerCase()) return null;
    return translated;
  } catch (err) {
    console.error('Error auto-translating text to Kinyarwanda:', err);
    return null;
  }
}

/** Translates a batch of strings in parallel, preserving order/length */
export async function translateManyToKinyarwanda(texts: string[]): Promise<(string | null)[]> {
  return Promise.all(texts.map((text) => translateToKinyarwanda(text)));
}
