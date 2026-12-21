/**
 * Whether a request to this site's API came from this site's own pages or
 * service worker. Browsers say where a request comes from in Sec-Fetch-Site,
 * and a page can't change it, so another website can't use its visitors'
 * browsers to call the API. A request without it (an older browser) passes.
 */
export function fromThisSite(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  return site === null || site === "same-origin";
}
