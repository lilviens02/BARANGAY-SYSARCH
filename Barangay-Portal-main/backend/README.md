# Barangay E-Docs Backend

## Setup
1. Copy `.env.example` to `.env`
2. Install dependencies: `npm install`
3. Start server: `npm run dev`

## API routes used by the current frontend
- `POST /api/register`
- `POST /api/login`
- `PUT /api/change-password`
- `GET /api/residents/me`
- `GET /api/resident-requests/:id`
- `POST /api/requests`
- `GET /api/requests`
- `POST /api/requests/:id/approve`
- `POST /api/requests/:id/reject`
- `GET /api/pending-residents`
- `PUT /api/residents/:id/approve`
- `PUT /api/residents/:id/reject`
- `GET /api/users?search=...`
- `POST /api/create-staff`
- `GET /api/certificates/:id`
- `GET /api/certificates/download/:referenceNo`
- `GET /api/messages/:id`

## Notes
- Frontend login role selection is treated as a hint only.
- Resident account approval is required before login.
- Staff must change password if `MustChangePassword = 1`.
- File upload for resident requests uses the field name `file`.
- Certificates are generated into the `certificates/` folder.
