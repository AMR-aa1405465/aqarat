# Aqarat MVP - Real Estate Pin Directory

A production-ready MVP for a real-estate "pins on map" directory with filtering, user-submitted pins, manager-controlled geo-fence, Arabic language support, and neo-brutalism UI.

## Tech Stack
- **Frontend**: React (TypeScript), Vite, Leaflet, i18next
- **Backend**: Node.js (Express), TypeScript, SQLite3, Knex
- **Styling**: Neo-brutalism (Tailwind CSS)

## Setup Instructions

### Prerequisites
- Node.js (v18+)
- npm

### Installation
1. Clone the repository
2. Install dependencies:
   ```bash
   npm install
   cd backend && npm install
   cd ../frontend && npm install
   ```
3. Configure backend environment variables:
   ```bash
   cp backend/.env.example backend/.env
   # then edit backend/.env and set strong JWT secrets
   ```

### Running the App
1. Start the backend:
   ```bash
   cd backend
   npm run dev
   ```
2. Start the frontend:
   ```bash
   cd frontend
   npm run dev
   ```

### Database Migrations & Seeding
```bash
cd backend
npm run migrate:latest
npm run seed:run
```

### Create Initial Manager
```bash
cd backend
npm run create-manager <username> <password>
```

## Security & Operations Baseline

- Set strong `MANAGER_JWT_SECRET` and `OWNER_JWT_SECRET` (at least 32 chars each).
- Configure `ALLOWED_ORIGINS` to your exact frontend origin(s) in production.
- Use HTTPS in production:
  - Set `HTTPS_ENABLED=true`, `HTTPS_KEY_PATH`, and `HTTPS_CERT_PATH` if running Node directly.
  - Or place the app behind a TLS terminator/reverse proxy and set `TRUST_PROXY=true`.
- Monitor:
  - `GET /api/health` for liveness checks.
  - Failed manager logins and HTTP 429 responses in logs for brute-force activity.
- Backups:
  ```bash
  cd backend
  npm run backup
  ```
  This creates timestamped backups for SQLite DB and uploads in `BACKUP_DIR`.
