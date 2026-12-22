/** The product and colour in a product page's link, or null when it isn't one.
 *  Written without URL(), which the mobile app's engine only partly supports. */
export function parseProductLink(link: string): { slug: string; colour: string | null } | null {
  const slug = link.match(/\/product\/([^/?#\s]+)/)?.[1];
  if (!slug) return null;
  const colour = link.match(/[?&]colour=([^&#\s]*)/)?.[1];
  try {
    return { slug: decodeURIComponent(slug), colour: colour ? decodeURIComponent(colour.replace(/\+/g, " ")) : null };
  } catch {
    return null;
  }
}
