import type { NextConfig } from "next";

// This app shows private, per-person data on almost every page, so every page
// is rendered fresh on each request (Cache Components is intentionally off).
const nextConfig: NextConfig = {
  serverExternalPackages: ["@prisma/client", "exceljs", "node-cron", "nodemailer"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
