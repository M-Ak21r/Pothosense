import { requireUser } from "@/lib/auth";
import PhotosWorkspace from "./photos-workspace";

export const instant = false;

export default async function PhotosPage() {
  await requireUser();
  return <PhotosWorkspace />;
}
