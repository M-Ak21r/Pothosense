# User guide

## Sign in

There is no public registration. Ask a Pothosense administrator to create your account, then open the application and sign in with your email and password. The root route redirects to the dashboard, and protected pages redirect unauthenticated visitors to `/login`. Invalid credentials and inactive accounts show the same sign-in error.

The browser stores only an HTTP-only session cookie; it cannot be read by client-side scripts. Sessions expire after seven days. Signing out invalidates the server-side session. Administrators can deactivate/reactivate accounts or change roles; either action revokes all current sessions for that user, who must sign in again after access is restored.

## Roles and administration

- **Inspector:** may upload and retrieve their own road photos.
- **Admin:** may use the inspector-level dashboard and `/admin/users`, upload photos, and retrieve any user's photos. Administrators can view account name, email, role, creation date, and active state; create inspector/admin accounts; change roles; and deactivate/reactivate accounts. Passwords cannot be viewed or retrieved.

Administrators cannot remove their own access. The last active administrator cannot be demoted or deactivated. Contact an administrator for access problems; password reset and self-service account recovery are not implemented.

## Upload road photos

Open **Upload photos** from the dashboard. Select or drag-and-drop JPEG (`.jpg`/`.jpeg`) or PNG (`.png`) images. The page shows previews and per-image transfer progress; successful images are saved and failed images can be retried. You can upload up to 10 files in one request. The default maximum is 10 MiB per image; deployments may set `MAX_UPLOAD_FILE_SIZE_BYTES` to a positive byte count. The server independently validates the extension, MIME type, and signature, fully decodes the image, and rejects images larger than 40 megapixels.

Original images are stored privately in the deployment's `UPLOAD_DIRECTORY` (default `../data/uploads` relative to the frontend process working directory), not in the public web directory. Inspectors can retrieve only photos they uploaded; administrators can retrieve all photos. Files are not downloadable from public static URLs.

GPS coordinates and horizontal positioning error are extracted from EXIF metadata when present and valid. Images without usable GPS metadata still upload successfully with no coordinates; browser location is never used. New uploads remain in the `PENDING` processing state. AI analysis and manual map placement are not available yet. Contact the deployment administrator to enable a durable, private upload directory and manage its backups.

## Initial setup for administrators

Developers/deployers apply migrations, then set `INITIAL_ADMIN_NAME`, `INITIAL_ADMIN_EMAIL`, and `INITIAL_ADMIN_PASSWORD` in `frontend/.env` (or the process environment) and run `npm run db:seed:admin` from `frontend/`. The command creates only the first admin and refuses to proceed if an admin already exists. Do not expose these values or place them in source control. No public admin-provisioning endpoint exists.

For developers starting the services, use the setup and run instructions in the [root README](../README.md). The FastAPI service has only its process check at `GET /health`; it is independent of frontend authentication.
