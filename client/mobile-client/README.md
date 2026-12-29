# GATEGUARD User Mobile App

GATEGUARD mobile client built with **React Native**, **Expo**, **TypeScript**, **NativeWind (Tailwind CSS)**, and reusable UI components.

## Current state

- Mock/demo data has been removed.
- Service modules (`src/services/*`) are now API-ready placeholders (no seeded in-memory records).
- Authentication and domain screens will show empty/not-connected states until real backend endpoints are wired.

## Tech stack

- Expo SDK 58 + Expo Router (file-based routing)
- React Native 0.88 + React 19
- TypeScript (strict)
- NativeWind v4 + Tailwind CSS 3
- React Hook Form + Zod
- Lucide icons (`lucide-react-native`)

## Getting started

```bash
npm install
npx expo start
```

Then scan the QR code with Expo Go, or run:

```bash
npx expo start --android
npx expo start --ios
```

## Configuration

Set the backend base URL before wiring real data:

```bash
EXPO_PUBLIC_API_BASE_URL=http://localhost:4000
```

- In Expo Go/development the app auto-derives the API host from the Expo dev server (`http://<dev-host>:4000`) when `EXPO_PUBLIC_API_BASE_URL` is not set.
- Mobile self-registration posts to `POST /api/registrations` on the GATEGUARD API. The API creates the auth user (email pre-confirmed), uploads profile/ID images to the private `registration-documents` bucket, and stores a pending request for admin review — no Supabase email confirmation step is required on mobile.

## Project structure

```
app/                 # Expo Router screens
  (auth)/            # Login, register, forgot password
  (app)/             # Protected app shell
    (tabs)/          # Bottom tabs (Dashboard, Vehicles, History, Notifications, Profile)
    visitor/         # Visitor pass stack
    settings/        # Settings stack
src/
  components/ui/     # Reusable UI primitives
  components/layout/ # Screen, empty/error/loading states, form field
  components/shared/ # Domain components
  context/           # Auth context
  hooks/             # Async data hook
  lib/               # Utils, formatters, constants, schemas
  services/          # API/service layer (no mock seed data)
  types/             # TypeScript domain types
```
