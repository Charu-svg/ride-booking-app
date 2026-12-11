# RideAdmin - Admin Dashboard

Admin panel for managing ride booking operations with 2FA login and email OTP.

## Quick Start

```bash
# Backend
cd backend
npm install
npm start

# Admin Dashboard
cd admin-dashboard
npm install
npm run dev
```

Open http://localhost:5173

The admin dashboard uses `VITE_API_URL` for local development and
`VITE_PRODUCTION_API_URL` for production builds. Production defaults to the
configured hosted API; set `VITE_PRODUCTION_API_URL` in the hosting environment
if you deploy the backend elsewhere.

The rider and partner apps use `EXPO_PUBLIC_API_URL` for development and
`EXPO_PUBLIC_PRODUCTION_API_URL` for production builds. Production defaults to
the configured hosted API; set `EXPO_PUBLIC_PRODUCTION_API_URL` in the EAS build
environment if you deploy the backend elsewhere.

## Before production deployment

Set `NODE_ENV=production`, use a strong unique `JWT_SECRET`, configure a real
SMS OTP provider, and provide the Razorpay key ID, key secret, and webhook
secret. Configure `ADMIN_DASHBOARD_URL` for the deployed dashboard. Restrict
the Google Maps key to the app identifiers and APIs it needs. The Render
blueprint lists required production secrets; set `MONGO_URI`, admin credentials,
email credentials, MSG91 credentials/template, and Razorpay credentials in the
Render service environment before deploying. The API service uses `backend` as
its Render root directory. Health checks return 503 until MongoDB is connected.

The previously embedded Google Maps key should be rotated in Google Cloud
Console. Put the replacement in `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` in each
mobile-app build environment; it is injected by `app.config.js` and must be
restricted to the app's package/bundle ID, signing certificate, and required
Maps APIs.

## Local admin testing

The local backend seeds an admin account from `ADMIN_EMAIL` and `ADMIN_PASSWORD`
in `backend/.env`. In development, when `SENDGRID_API_KEY` is unset, the admin
login OTP is printed to the backend terminal. This OTP fallback is disabled in
production. Choose a new email if you need to seed a separate test account;
existing accounts are not reset by the seed script.

## Features

- 2FA login (password + email OTP)
- Dashboard with real-time stats
- User & driver management
- Ride & booking management
- Payment tracking
- Login notification emails

## Tech Stack

- React 18 + TypeScript + TailwindCSS
- Node.js + Express.js
- MongoDB
- Gmail SMTP (Nodemailer)

## License

MIT
