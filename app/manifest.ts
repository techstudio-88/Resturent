import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/", name: "TapMenu — Restaurant OS", short_name: "TapMenu",
    description: "Restaurant operations, QR menus and order management.",
    start_url: "/", scope: "/", display: "standalone",
    display_override: ["standalone", "minimal-ui"], orientation: "any",
    background_color: "#F8F4EF", theme_color: "#210B12", categories: ["business", "food"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }
    ]
  };
}
