/** Link de calendário da agenda: formato do código e endereços de assinatura. */

/** 32 bytes em base64url, sem preenchimento: 43 caracteres. */
export const FEED_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export const feedPath = (token: string) => `/api/agenda-feed/${token}.ics`;

/** Endereços para assinar: HTTPS (cópia), webcal (abre o calendário) e Google. */
export function feedLinks(token: string, origin: string) {
  const https = new URL(feedPath(token), origin).toString();
  const webcal = https.replace(/^https?:/, "webcal:");
  return {
    https,
    webcal,
    google: `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`,
  };
}
