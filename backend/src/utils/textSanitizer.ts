const URL_LIKE_RE =
  /(?:https?:\/\/|www\.|wa\.me\/|api\.whatsapp\.com\/|chat\.whatsapp\.com\/|whatsapp:\/\/)[^\s<>()\[\]{}"']+/gi;

/**
 * Remove any URL/WhatsApp-like links from user-provided offer text.
 * We keep the rest of the text intact and normalize whitespace.
 */
export function stripLinksFromText(input: unknown): string | null {
  if (input === null || input === undefined) return null;
  const s = String(input);
  if (!s.trim()) return null;

  const withoutLinks = s.replace(URL_LIKE_RE, '');

  // Normalize whitespace without destroying intentional newlines.
  const normalized = withoutLinks
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return normalized ? normalized : null;
}

