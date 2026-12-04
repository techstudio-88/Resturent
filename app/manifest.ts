import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/", name: "TapMenu — Restaurant OS", short_name: "TapMenu",
    description: "Restaurant operations, QR menus and order management.",
    start_url: "/", scope: "/", display: "standalone",
    display_override: ["standalone", "minimal-ui"], orientation: "any",
    background_color: "#F8F4EF", theme_color: "#210B12", categories: ["business", "food"],
    icons: [
      { src: "/icons/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/icons/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "maskable" }
    ]
  };
}