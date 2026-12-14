# Testing

## Automated

```bash
npm test
cd ai-service && python -m pytest
```

Covers authentication helpers, RBAC middleware, AI classification, duplicate detection, and assignment status mapping.

## End-to-end workflow

1. Sign in as `citizen@resqnet.local` / `Citizen123!`.
2. Submit an incident at `/incidents/new` with GPS if available.
3. Confirm the API stores the incident and an AI assessment.
4. Sign in as `dispatcher@resqnet.local` / `Dispatch123!`.
5. Open the incident, review AI recommendations, assign `responder@resqnet.local`.
6. Sign in as the responder (web or Android) and accept, then set En Route → Arrived → In Progress → Resolved.
7. Confirm live map and notification updates.
8. Open analytics as dispatcher/admin and confirm counts increased.

## Android

```bash
cd mobile
npx expo start --android
```

Use `EXPO_PUBLIC_API_URL=http://<lan-ip>:4000/api` on a physical device.
