import path from "node:path";

export function getUploadDirectory(configuredPath = process.env.UPLOAD_DIRECTORY) {
  const directory = path.resolve(/*turbopackIgnore: true*/ configuredPath || "../data/uploads");
  const publicDirectory = path.resolve(process.cwd(), "public");
  if (directory === publicDirectory || directory.startsWith(`${publicDirectory}${path.sep}`)) {
    throw new Error("UPLOAD_DIRECTORY must be outside frontend/public.");
  }
  return directory;
}
