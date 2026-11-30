# User guide

## Sign in

There is no public registration. Ask a Pothosense administrator to create your account, then open the application and sign in with your email and password. The root route redirects to the dashboard, and protected pages redirect unauthenticated visitors to `/login`. Invalid credentials and inactive accounts show the same sign-in error.

The browser stores only an HTTP-only session cookie; it cannot be read by client-side scripts. Sessions expire after seven days. Signing out invalidates the server-side session. Administrators can deactivate/reactivate accounts or change roles; either action revokes all current sessions for that user, who must sign in again after access is restored.

## Roles and administration

- **Inspector:** may sign in, submit road photos, view detection results for photos they uploaded, and read maintenance tickets linked to their reports. Ticket views are read-only.
- **Admin:** may use inspector-level areas, review all reports, manage maintenance tickets/teams, and use `/admin/users`. Administrators can view account name, email, role, creation date, and active state; create inspector/admin accounts; change roles; and deactivate/reactivate accounts. Passwords cannot be viewed or retrieved.
- Both roles can open the GIS monitoring map. Administrators see all geotagged reports; inspectors see only reports from their own uploaded photographs.

Administrators cannot remove their own access. The last active administrator cannot be demoted or deactivated. Contact an administrator for access problems; password reset and self-service account recovery are not implemented.

## Initial setup for administrators

Developers/deployers apply migrations, then set `INITIAL_ADMIN_NAME`, `INITIAL_ADMIN_EMAIL`, and `INITIAL_ADMIN_PASSWORD` in `frontend/.env` (or the process environment) and run `npm run db:seed:admin` from `frontend/`. The command creates only the first admin and refuses to proceed if an admin already exists. Do not expose these values or place them in source control. No public admin-provisioning endpoint exists.

For developers starting the services, use the setup and run instructions in the [root README](../README.md). FastAPI is independent of frontend authentication and uses a separate service token for inference.

## Uploading and processing road photos

Open **Road photo detection** from the dashboard, choose a JPEG, PNG, or WebP image up to 10 MiB, and select **Upload and detect**. Multipart requests are also capped at 10 MiB plus 64 KiB, including multipart overhead. Valid EXIF GPS coordinates and GPSDOP accuracy are saved when present; missing or invalid GPS values are left null. The original image is retained unchanged while the server sends its bytes to the independent AI service. Your list displays processing status, detection count, confidence, provisional severity, and model version. A failed inference leaves the upload intact; select **Retry** to run it again.

The service can return multiple potholes from one image. A completed result with zero detections means the current model did not return a pothole above its configured threshold; it does not prove that the road is clear. Only your own photos are listed.

Severity is a provisional estimate based on each bounding box's fraction of the full image (under 1% `LOW`, 1% to under 5% `MEDIUM`, at least 5% `CRITICAL`). Framing and perspective can change this estimate, and a single image does not show depth or subsurface damage. An authorized reviewer must assess the result before maintenance action. The estimate has not been validated for accuracy.

If processing fails because the AI service is unavailable, times out, or rejects a response, the photo remains stored and can be retried. The AI model must be installed and verified by the operator. See [AI model documentation](AI-MODEL.md) for provenance and limitations.

If the server reports incomplete AI service configuration, an administrator must configure both the private server-side `AI_SERVICE_URL` and `AI_SERVICE_TOKEN`. Neither setting is exposed to the browser.

## Pothole reports and human review

Open **Pothole reports** from the dashboard or at `/reports`. Results are server-paginated and can be searched by full report ID and filtered by AI severity, review status, photo processing status, and upload date. Inspectors see only detections associated with their own photographs. Administrators see reports from all inspectors.

Select a report to view its unchanged original photo, all detection boxes scaled to the saved source dimensions, each AI confidence/severity, and any verified severity. A missing GPS position is shown as `Location unavailable — photograph does not contain valid GPS metadata.` Valid EXIF coordinates are displayed with available GPSDOP and an OpenStreetMap preview/link.

Administrators can select each detection and approve it with a verified severity or reject it, optionally recording review notes. AI severity and confidence remain unchanged. Review status and current reviewer metadata are shown with a review history that retains each later correction. A rejected detection is retained rather than deleted. Inspectors can view reports and history but cannot submit or change reviews.

AI output is advisory; review approval is required before an administrator can create a maintenance ticket.

## GIS monitoring map

Open **GIS monitoring map** from the dashboard or at `/map`. The interactive OpenStreetMap view shows only reports with valid GPS coordinates in your authorized scope. Marker colors show effective severity (verified severity when available, otherwise AI severity): green `LOW`, yellow `MEDIUM`, orange `HIGH`, and red `CRITICAL`. Select a marker to see report confidence, review status, coordinates, ticket status, and links to the authorized report and ticket details. The report thumbnail uses the existing authenticated image endpoint.

Combine severity, review-status, and maintenance-status filters without reloading the page, or reset them. The summary shows all GPS-tagged authorized reports and counts by effective severity, reports without tickets, and active tickets; the visible-marker count reflects the current filters. Reports without valid GPS metadata are not mappable.

## Maintenance tickets and teams

Open **Maintenance tickets** from the dashboard. Administrators can create a ticket only from an approved report, set its priority, assign or reassign an active maintenance team, update notes, and move it through the allowed lifecycle: `OPEN`, `ASSIGNED`, `IN_PROGRESS`, `RESOLVED`, or `CANCELLED`. Every status, assignment, priority, and notes change is recorded with the administrator and timestamp. The report's AI severity/confidence and administrator review history remain unchanged by ticket management.

Administrators can use **Manage teams** from the ticket list to create teams with optional description and contact details, edit them, and activate/deactivate them. Inactive teams cannot be selected for new assignments. Inspectors can view ticket details and history only for their own reports; all ticket controls are administrator-only.

Ticket details include the original photo through the existing authenticated image route, the detection box when image dimensions are available, AI and verified severity, GPS/map preview when location metadata exists, and ticket history. Image uploads remain private.
