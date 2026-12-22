/** The website keeps categories, settings and promotions in its cache to spare
 *  the database. When the admin saves one of them, the website is told to load
 *  it again, so shoppers see the change within about a minute. */
const SHOPS = [
  ...new Set([import.meta.env.VITE_CUSTOMER_URL ?? "https://karachimartonline.com", "https://karachimartonline.com"]),
];
const CACHED = /\/rest\/v1\/(categories|platform_settings|promotions|promotion_products|rpc\/admin_set_product_discounts)\b/;

/** Tries again after a failure, so one dropped connection doesn't delay the change. */
async function tellShop(shop: string, authorization: string) {
  for (const wait of [0, 2000, 8000]) {
    await new Promise((r) => setTimeout(r, wait));
    const res = await fetch(`${shop}/api/refresh`, { method: "POST", headers: { authorization }, keepalive: true }).catch(() => null);
    if (res && res.status < 500) return;
  }
}

let timer: ReturnType<typeof setTimeout> | undefined;

export const fetchAndRefreshShop: typeof fetch = async (input, init) => {
  const res = await fetch(input, init);
  const url = input instanceof Request ? input.url : String(input);
  const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
  const auth = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined)).get("authorization");
  if (res.ok && auth && method !== "GET" && method !== "HEAD" && CACHED.test(url)) {
    // one call for several saves in a row; if it still fails, the cache runs out in 5 minutes
    clearTimeout(timer);
    timer = setTimeout(() => {
      for (const shop of SHOPS) void tellShop(shop, auth);
    }, 800);
  }
  return res;
};
