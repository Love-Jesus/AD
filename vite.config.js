import path from "path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import apiPlugin from "./src/vite-plugin-api";
// https://vite.dev/config/
export default defineConfig({
    // Order of plugins matters - apiPlugin needs to be first to handle API routes before React Router
    plugins: [apiPlugin(), react(), tailwindcss()],
    build: {
        rollupOptions: {
            output: {
                manualChunks: function (id) {
                    var _a;
                    if (!id.includes("node_modules"))
                        return;
                    var marker = "/node_modules/";
                    var subpath = id.split(marker)[1] || "";
                    var parts = subpath.split("/");
                    var packageName = ((_a = parts[0]) === null || _a === void 0 ? void 0 : _a.startsWith("@"))
                        ? "".concat(parts[0], "/").concat(parts[1])
                        : parts[0];
                    if (packageName === "firebase") {
                        if (subpath.includes("/auth/"))
                            return "vendor-firebase-auth";
                        if (subpath.includes("/firestore/"))
                            return "vendor-firebase-firestore";
                        if (subpath.includes("/database/"))
                            return "vendor-firebase-database";
                        if (subpath.includes("/functions/"))
                            return "vendor-firebase-functions";
                        if (subpath.includes("/storage/"))
                            return "vendor-firebase-storage";
                        return "vendor-firebase-core";
                    }
                    if (packageName === null || packageName === void 0 ? void 0 : packageName.startsWith("@mui/"))
                        return "vendor-mui";
                    if (packageName === null || packageName === void 0 ? void 0 : packageName.startsWith("@radix-ui/"))
                        return "vendor-radix";
                    if (packageName === null || packageName === void 0 ? void 0 : packageName.startsWith("@tiptap/"))
                        return "vendor-tiptap";
                    if (packageName === null || packageName === void 0 ? void 0 : packageName.startsWith("@emotion/"))
                        return "vendor-emotion";
                    if (packageName === "recharts")
                        return "vendor-charts";
                    if (packageName === "three")
                        return "vendor-three";
                    if (packageName === "framer-motion" || packageName === "motion")
                        return "vendor-motion";
                    if (packageName === "lucide-react")
                        return "vendor-lucide";
                    if (packageName === "date-fns")
                        return "vendor-date";
                    if (packageName === "react" ||
                        packageName === "react-dom" ||
                        packageName === "react-router-dom" ||
                        id.includes("scheduler")) {
                        return "vendor-react";
                    }
                    var keepShared = new Set([
                        "cookie",
                        "@babel/runtime",
                        "detect-node-es",
                        "dom-helpers",
                        "@popperjs/core",
                        "set-cookie-parser",
                        "tippy.js",
                    ]);
                    if (packageName && keepShared.has(packageName)) {
                        return "vendor";
                    }
                    if (packageName) {
                        return "vendor-".concat(packageName.replace("@", "").replace("/", "-"));
                    }
                    return "vendor";
                },
            },
        },
    },
    resolve: {
        alias: {
            "@": path.resolve(__dirname, "./src"), // Resolving the alias to the src folder
        },
    },
    server: {
        // Configure CORS for local development
        cors: true,
        // Serve static files from the public directory
        fs: {
            strict: false,
        }
    },
});
