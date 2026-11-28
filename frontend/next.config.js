const nextConfig = {
    /* config options here */
    cacheComponents: true,
    partialPrefetching: true,
    serverExternalPackages: ["exifr", "sharp"],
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
