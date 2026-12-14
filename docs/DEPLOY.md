# Deployment

## Web and API

1. Provision PostgreSQL 16.
2. Set `DATABASE_URL` and a unique `JWT_SECRET`.
3. Run `npm --prefix backend run db:init`.
4. Optionally start the AI service: `uvicorn main:app --app-dir ai-service --port 8000`.
5. Build: `npm run build`.
6. Start API (`npm --prefix backend start`) and web (`npm --prefix frontend start`).

Docker:

```bash
docker compose -f docker/docker-compose.yml up --build
```

## Database backups

```bash
pg_dump -U postgres -d resqnet > backup-$(date +%F).sql
psql -U postgres -d resqnet < backup-YYYY-MM-DD.sql
```

Store dumps off the application host. Rotate `JWT_SECRET` only after signing users out.

## Android APK

```bash
cd mobile
npx expo login   # if using EAS
npx eas build -p android --profile preview
```

The preview profile emits an APK. Local unsigned debug APKs require Android Studio / SDK:

```bash
npx expo prebuild -p android
cd android && ./gradlew assembleRelease
```

## Map keys

Development maps use OpenStreetMap tiles. No Google Maps key is required. For production Google Maps on Android, add `googleMaps.apiKey` in `mobile/app.json` and keep it in EAS secrets, not source control.
