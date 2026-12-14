const CLOUDINARY_HOST = "res.cloudinary.com";
const UPLOAD_PREFIX = /^(\/[^/]+\/image\/upload\/)(.*)$/;

/** Card cover: at most 800px wide, no crop — the whole image keeps
 *  its own ratio and is contained on a soft backdrop in the card. */
export const CARD_TRANSFORMATION = "w_800,c_limit,f_auto,q_auto";
/** Detail hero: at most 1200px wide, no crop — the full image keeps its own ratio. */
export const HERO_TRANSFORMATION = "w_1200,c_limit,f_auto,q_auto";
/** Author/account avatar: rendered at most 56px, so 112px covers retina. */
export const AVATAR_TRANSFORMATION = "w_112,h_112,c_fill,f_auto,q_auto";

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

/** Small square avatar URL. Non-Cloudinary URLs pass through unchanged. */
export function avatarUrl(src: string): string {
  return withTransformation(src, AVATAR_TRANSFORMATION);
}

/**
 * Blurred-backdrop source: it renders behind a blur at low opacity, so a
 * 64px-wide derivative is visually identical and a fraction of the bytes.
 */
export function coverBackdropUrl(src: string): string {
  return withTransformation(src, "w_64,c_limit,f_auto,q_auto");
}

/**
 * Responsive candidates for the raw <img> covers. Undefined for
 * non-Cloudinary sources (the single src is then the only candidate).
 */
function srcSet(
  src: string,
  variants: { width: number; transformation: string }[],
): string | undefined {
  const candidates = variants.map(
    ({ width, transformation }) =>
      `${withTransformation(src, transformation)} ${width}w`,
  );
  // withTransformation passes non-Cloudinary URLs through untouched, which
  // would repeat the same URL at every width — not a real srcSet.
  if (candidates.some((candidate) => candidate.startsWith(`${src} `)))
    return undefined;
  return candidates.join(", ");
}

/** Card cover candidates: 400w for grid cards, 800w for featured/retina. */
export function coverCardSrcSet(src: string): string | undefined {
  return srcSet(src, [
    { width: 400, transformation: "w_400,c_limit,f_auto,q_auto" },
    { width: 800, transformation: CARD_TRANSFORMATION },
  ]);
}

/** Hero cover candidates, uncropped at each width. */
export function coverHeroSrcSet(src: string): string | undefined {
  return srcSet(src, [
    { width: 640, transformation: "w_640,c_limit,f_auto,q_auto" },
    { width: 960, transformation: "w_960,c_limit,f_auto,q_auto" },
    { width: 1200, transformation: HERO_TRANSFORMATION },
  ]);
}
