/**
 * Abhilekh Blogs & Updates — Frontend Configuration
 * Auto-uses same-origin ("") when served directly from Express / Cloud Run / localhost
 * so HttpOnly SameSite=Lax cookies work reliably across all browsers.
 * When hosted on GitHub Pages (split origin), targets the Cloud Run API origin with credentials.
 */
(function () {
  const host = (typeof location !== "undefined" && location.hostname) || "";
  const isGitHubPages = host.endsWith("github.io");
  const isSplitLocalPreview = host === "127.0.0.1" && location.port === "8765";

  window.ABHILEKH_BLOG_CONFIG = {
    apiBaseUrl: isGitHubPages || isSplitLocalPreview
      ? "https://abhilekh-blog-api-926628824213.asia-southeast1.run.app"
      : "",
    allowedDomain: "shapoorji.com",
    pageSize: 8,
    commentsPageSize: 10,
    maxImages: 10,
    maxImageBytes: 680 * 1024
  };
})();
