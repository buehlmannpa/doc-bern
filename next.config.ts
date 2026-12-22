import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Nur im Testbau (E2E_PG=1): normale PostgreSQL-Datenbank statt Neon-Treiber. In Produktion ohne Wirkung.
  webpack: (config) => {
    if (process.env.E2E_PG === "1") {
      config.resolve.alias = {
        ...config.resolve.alias,
        "@vercel/postgres": path.resolve(__dirname, "tests/support/pg-shim.ts"),
      };
    }
    return config;
  },
  // Reine Lint-Warnungen sollen das Production-Deployment nicht blockieren.
  eslint: {
    ignoreDuringBuilds: true,
  },
  async headers() {
    const prod = process.env.VERCEL_ENV === "production" || process.env.NODE_ENV === "production" && !process.env.VERCEL_ENV;
    // Vercel-Vorschau-Kommentare (nur DEV/Vorschau) laden Skripte und Rahmen von vercel.live
    const live = prod ? "" : " https://vercel.live https://*.pusher.com wss://*.pusher.com";
    const csp = [
      "default-src 'self'",
      `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "production" ? "" : " 'unsafe-eval'"}${live}`,
      `style-src 'self' 'unsafe-inline'${live ? " https://vercel.live" : ""}`,
      "img-src 'self' data: blob: https:",
      `connect-src 'self' https://vercel.com https://*.vercel-storage.com${live}`,
      `font-src 'self' data:${live ? " https://vercel.live https://assets.vercel.com" : ""}`,
      `frame-src 'self'${live ? " https://vercel.live" : ""}`,
      "frame-ancestors 'none'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join("; ");
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
        ],
      },
    ];
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "**.public.blob.vercel-storage.com" },
    ],
  },
};

export default nextConfig;
