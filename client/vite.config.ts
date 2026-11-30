import path from "node:path";
import {fileURLToPath} from "node:url";
import react from "@vitejs/plugin-react";
import {defineConfig} from "vite";

const projectRoot = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(({command}) => {
    if (command === "build") process.env.NODE_ENV = "production";
    return {
        root: projectRoot,
        plugins: [react()],
        worker: {format: "es"},
        build: {
            outDir: path.resolve(projectRoot, "../dist/client"),
            emptyOutDir: true,
            sourcemap: false,
            rolldownOptions: {
                output: {
                    strictExecutionOrder: true,
                    codeSplitting: {
                        includeDependenciesRecursively: false,
                        minSize: 50_000,
                        maxSize: 900_000,
                        groups: [
                            {name: "vendor", test: /[\\/]node_modules[\\/]/},
                            {name: "studio", test: /[\\/]client[\\/]src[\\/]/},
                        ],
                    },
                },
            },
        },
        server: {
            proxy: {
                "/api": {
                    target: "http://127.0.0.1:3200",
                    changeOrigin: true,
                },
            },
        },
    };
});
