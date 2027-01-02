import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

const customPlusEntry = process.env.TEMPO_PLUS_WEB_ENTRY
  ? path.resolve(process.env.TEMPO_PLUS_WEB_ENTRY)
  : path.resolve(__dirname, "../plus/web/index.ts");
const disablePlus = process.env.VITE_TEMPO_DISABLE_PLUS === "true";
const tempoPlusEntry =
  !disablePlus && fs.existsSync(customPlusEntry)
    ? customPlusEntry
    : path.resolve(__dirname, "src/plus/ossPlugin.ts");

export default defineConfig({
  resolve: {
    alias: {
      "@tempo-plus": tempoPlusEntry,
    },
    dedupe: ["react", "react-dom"],
  },
  plugins: [
    react(),
    VitePWA({
      registerType: "prompt",
      includeAssets: [
        "fonts/outfit-variable.woff2",
        "icons/tempo-icon.svg",
        "icons/apple-touch-icon.png",
        "icons/icon-192.png",
        "icons/icon-512.png",
        "icons/icon-maskable-512.png",
        "og-card.png",
      ],
      manifest: {
        name: "Tempo",
        short_name: "Tempo",
        description: "The social timetable. A flexible Material 3 Expressive timetable for school, college, work and everyday life.",
        id: "/",
        start_url: "/",
        scope: "/",
        display: "standalone",
        orientation: "any",
        background_color: "#0b0f0a",
        theme_color: "#0b0f0a",
        icons: [
          {
            src: "/icons/icon-192.png",
            sizes: "192x192",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "/icons/icon-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "/icons/icon-maskable-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
        screenshots: [
          {
            src: "/screenshots/mobile-today.png",
            sizes: "780x1688",
            type: "image/png",
            form_factor: "narrow",
            label: "Today view showing live session countdown and shared free time on mobile",
          },
          {
            src: "/screenshots/mobile-timetable.png",
            sizes: "780x1688",
            type: "image/png",
            form_factor: "narrow",
            label: "Daily timetable timeline with colour-coded sessions on mobile",
          },
          {
            src: "/screenshots/desktop-today.png",
            sizes: "1280x800",
            type: "image/png",
            form_factor: "wide",
            label: "Tempo desktop Today dashboard with live rhythm, shared frees, and progress",
          },
          {
            src: "/screenshots/desktop-timetable.png",
            sizes: "1280x800",
            type: "image/png",
            form_factor: "wide",
            label: "Tempo desktop Timetable view with week navigation and daily schedule",
          },
        ],
        shortcuts: [
          {
            name: "Today",
            short_name: "Today",
            description: "See what's on now and coming up today",
            url: "/",
            icons: [
              {
                src: "/icons/icon-192.png",
                sizes: "192x192",
                type: "image/png",
              },
            ],
          },
          {
            name: "Timetable",
            short_name: "Timetable",
            description: "View and edit your weekly timetable",
            url: "/timetable",
            icons: [
              {
                src: "/icons/icon-192.png",
                sizes: "192x192",
                type: "image/png",
              },
            ],
          },
          {
            name: "Meet-ups",
            short_name: "Meet-ups",
            description: "Check pins and plans with friends",
            url: "/meetups",
            icons: [
              {
                src: "/icons/icon-192.png",
                sizes: "192x192",
                type: "image/png",
              },
            ],
          },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,woff2,json}"],
        // @noble/curves X25519 fallback chunk: only browsers without
        // WebCrypto X25519 should ever download it, so keep it out of the
        // precache (it is still fetched on demand when needed).
        // Keep large PWA install screenshots and iOS launch splashes out of
        // the initial precache payload as well.
        globIgnores: ["**/ed25519-*.js", "**/screenshots/**", "**/icons/splash-*.png"],
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/api\//, /^\/\.well-known\//],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/tiles\.openfreemap\.org\/.*/i,
            handler: "CacheFirst",
            options: {
              cacheName: "tempo-map-tiles-v1",
              expiration: {
                maxEntries: 250,
                maxAgeSeconds: 7 * 24 * 60 * 60,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
        ],
      },
    }),
  ],
  server: {
    fs: {
      allow: [".."],
    },
  },
  build: {
    outDir: "dist",
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules/maplibre-gl")) return "maplibre";
          if (id.includes("node_modules/@m3e/")) return "m3e";
          return undefined;
        },
      },
    },
  },
});
