// Viewer-request function on /details/*: an alias host redirects permanently
// to the same path on that environment's portal origin. On a portal host,
// crawlers get the pre-rendered page and real users get the app shell. This
// is the only copy of the crawler list.
const CRAWLER_TOKENS = [
  "bot", // Googlebot, Bingbot, GPTBot, ClaudeBot, DuckDuckBot, Applebot...
  "google-inspectiontool",
  "crawler",
  "spider", // Baiduspider...
  "slurp", // Yahoo
  "facebookexternalhit", // Facebook/Instagram link previews
  "embedly",
  "quora link preview",
  "outbrain",
  "pinterest",
  "vkshare",
  "w3c_validator",
  "whatsapp",
  "telegram",
  "aodn-seo-verify", // our own smoke check, see CRAWLER_UA
];
const CRAWLER_UA_PATTERN = new RegExp(CRAWLER_TOKENS.join("|"), "i");

// The portal-alias Vite plugin copies this object into the browser bundle.
const PORTAL_ALIAS = {
  "portal-beta.aodn.org.au": "https://portal.aodn.org.au",
  "portal-production.aodn.org.au": "https://portal.aodn.org.au",
  "portal-edge.edge.aodn.org.au": "https://portal.edge.aodn.org.au",
  "portal-staging.staging.aodn.org.au": "https://portal.staging.aodn.org.au",
};

// CloudFront supplies decoded query values. Encode them so Location keeps
// the request's query string.
function queryString(querystring) {
  if (!querystring) {
    return "";
  }

  const pairs = [];
  for (const key in querystring) {
    const item = querystring[key];
    const values = item.multiValue
      ? item.multiValue.map(function (entry) {
          return entry.value;
        })
      : [item.value];
    for (let i = 0; i < values.length; i++) {
      pairs.push(encodeURIComponent(key) + "=" + encodeURIComponent(values[i]));
    }
  }

  return pairs.length > 0 ? "?" + pairs.join("&") : "";
}

// cloudfront function name must be "handler"
function handler(event) {
  const request = event.request;
  const hostHeader = request.headers.host;
  const host = hostHeader ? hostHeader.value.toLowerCase() : "";

  // Run before the user-agent rewrite so Location keeps /details/<uuid>,
  // not the internal /prerender or /index.html path.
  const origin = PORTAL_ALIAS[host];
  if (origin) {
    return {
      statusCode: 301,
      statusDescription: "Moved Permanently",
      headers: {
        location: {
          value: origin + request.uri + queryString(request.querystring),
        },
      },
    };
  }

  const uri = request.uri;
  const userAgentHeader = request.headers["user-agent"];
  const userAgent = userAgentHeader ? userAgentHeader.value : "";

  // Only rewrite /details/<uuid> requests; anything else passes through.
  // Ids may contain dots (ASAC_2201_HCL_0.5), so no "looks like a file" check.
  const match = uri.match(/^\/details\/([^/]+)\/?$/);

  if (!match) {
    return request;
  }

  const uuid = match[1];

  if (CRAWLER_UA_PATTERN.test(userAgent)) {
    request.uri = "/prerender/details/" + uuid + "/index.html";
  } else {
    request.uri = "/index.html";
  }

  return request;
}
