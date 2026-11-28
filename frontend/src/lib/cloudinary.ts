const CLOUDINARY_HOST = "res.cloudinary.com";
const UPLOAD_PREFIX = /^(\/[^/]+\/image\/upload\/)(.*)$/;

/** Card cover: 800×450 (16:9), smart crop keeps the subject in frame, never distorts. */
export const CARD_TRANSFORMATION = "w_800,h_450,c_fill,g_auto,f_auto,q_auto";
/** Detail hero: at most 1200px wide, no crop — the full image keeps its own ratio. */
export const HERO_TRANSFORMATION = "w_1200,c_limit,f_auto,q_auto";

function withTransformation(src: string, transformation: string): string {
  let url: URL;
  try {
    url = new URL(src);
  } catch {
    return src;
  }
  if (
    url.protocol !== "https:" ||
    url.hostname !== CLOUDINARY_HOST ||
    url.username ||
    url.password ||
    url.port ||
    url.search ||
    url.hash
  ) {
    return src;
  }
  const match = UPLOAD_PREFIX.exec(url.pathname);
  if (!match) return src;
  const [, prefix, rest] = match;
  // A comma in the first segment after /upload/ means the URL is already transformed.
  if (rest.split("/")[0].includes(",")) return src;
  return `${url.origin}${prefix}${transformation}/${rest}`;
}

/** Card-sized cover URL (lists, feeds, related articles). Non-Cloudinary URLs pass through unchanged. */
export function coverCardUrl(src: string): string {
  return withTransformation(src, CARD_TRANSFORMATION);
}

/** Detail-page hero URL. Non-Cloudinary URLs pass through unchanged. */
export function coverHeroUrl(src: string): string {
  return withTransformation(src, HERO_TRANSFORMATION);
}
