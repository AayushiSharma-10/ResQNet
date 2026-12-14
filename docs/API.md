# ResQNet API

Base URL: `http://localhost:4000/api`

Authenticate with `Authorization: Bearer <jwt>`.

## Auth

- `POST /auth/register` — citizen registration
- `POST /auth/login`
- `GET /auth/me`
- `PATCH /auth/me`
- `POST /auth/logout`
- `POST /auth/device-token` — Expo push token

## Incidents

- `GET /incidents`
- `GET /incidents/:id`
- `POST /incidents` — creates incident, runs AI triage, notifies dispatchers
- `PATCH /incidents/:id/dispatch` — dispatcher assignment (human confirmed)
- `PATCH /incidents/:id/assignment` — responder accept/reject/status
- `POST /incidents/:id/notes`
- `PATCH /incidents/:id/status`

## Operations

- `GET /resources` `POST /resources` `PATCH /resources/:id`
- `GET /hospitals` `GET /hospitals/me` `PATCH /hospitals/me/capacity`
- `GET /responders` `PATCH /responders/me` `PATCH /responders/me/location`
- `GET /map/snapshot`
- `GET /notifications` `PATCH /notifications/:id/read` `POST /notifications/read-all`
- `GET /alerts` `POST /alerts`
- `POST /files/upload` `GET /files/:id`
- `GET /analytics/summary`
- `POST /ai/triage`
- `GET /users` `POST /users` `PATCH /users/:id` `GET /users/audit`

## Real-time (Socket.IO)

Connect to `http://localhost:4000` with `{ auth: { token } }`.

Events: `incident:created`, `incident:status`, `dispatch:updated`, `assignment:updated`, `responder:location` (dispatch roles only), `hospital:capacity`, `notification:new`, `alert:created`.

Rooms: `user:{id}`, `role:{role}`, `incident:{id}`.
