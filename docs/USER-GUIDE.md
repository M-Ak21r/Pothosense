# User guide

## Sign in

There is no public registration. Ask a Pothosense administrator to create your account, then open the application and sign in with your email and password. The root route redirects to the dashboard, and protected pages redirect unauthenticated visitors to `/login`. Invalid credentials and inactive accounts show the same sign-in error.

The browser stores only an HTTP-only session cookie; it cannot be read by client-side scripts. Sessions expire after seven days. Signing out invalidates the server-side session. Administrators can deactivate/reactivate accounts or change roles; either action revokes all current sessions for that user, who must sign in again after access is restored.

## Roles and administration

- **Inspector:** may sign in and access the inspector-level dashboard. Inspector photo submission, detection review, and maintenance workflows are not implemented in this stage.
- **Admin:** may use the inspector-level dashboard and `/admin/users`. Administrators can view account name, email, role, creation date, and active state; create inspector/admin accounts; change roles; and deactivate/reactivate accounts. Passwords cannot be viewed or retrieved.

Administrators cannot remove their own access. The last active administrator cannot be demoted or deactivated. Contact an administrator for access problems; password reset and self-service account recovery are not implemented.

## Initial setup for administrators

Developers/deployers apply migrations, then set `INITIAL_ADMIN_NAME`, `INITIAL_ADMIN_EMAIL`, and `INITIAL_ADMIN_PASSWORD` in `frontend/.env` (or the process environment) and run `npm run db:seed:admin` from `frontend/`. The command creates only the first admin and refuses to proceed if an admin already exists. Do not expose these values or place them in source control. No public admin-provisioning endpoint exists.

For developers starting the services, use the setup and run instructions in the [root README](../README.md). The FastAPI service has only its process check at `GET /health`; it is independent of frontend authentication.
