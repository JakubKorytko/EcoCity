<div align="center">

<img src="./src/public/images/favicon.svg" alt="EcoCity logo" width="96" height="96" />

# EcoCity

**Report environmental problems in your city and follow them until they are fixed.**

[![License: MIT](https://img.shields.io/badge/license-MIT-1f6b4b)](LICENSE)
[![Node.js](https://img.shields.io/badge/node-%E2%89%A520-1f6b4b)](https://nodejs.org)
[![Built with PigletJS](https://img.shields.io/badge/built%20with-PigletJS-ff6a1a)](https://www.npmjs.com/package/pigletjs)

[Live demo](https://ecocity.korytko.dev/) | [Features](#features) | [Run it](#run-it) | [Demo mode](#demo-mode) | [API](#api-endpoints)

<img src="docs/home.png" alt="The EcoCity home page" width="720">

</div>

- **Residents** report pollution, illegal dumping and similar problems with a photo and a place on the map, and discuss them in comments.
- **Administrators** move each report through New, Pending and Resolved, and the history is shown as a timeline.
- **Every visitor gets a private sandbox** of the data that disappears after an hour, so the demo is safe to leave open to the public.
- **No bundler and no `node_modules`**: it runs on [PigletJS](https://www.npmjs.com/package/pigletjs), a small framework of web components, with Node.js and SQLite.

## Features

- **Accounts**: Registration, sign in with a cookie session, "Remember me", and password reset without email (see [Accounts](#accounts))
- **Environmental Reporting**: Submit reports with a title, location, description and an optional photo; edit or delete your own
- **Search and filters**: Search, status and "this week" filters, ten reports per page
- **Administration**: An admin can change the status of any report, with the history shown on the report page
- **Community Engagement**: Comment on reports and collaborate on solutions
- **Geolocation**: Place suggestions while typing, coordinates for the report and an embedded OpenStreetMap map (see [Photos and location](#photos-and-location))
- **Profile**: Change your name, photo (drag and drop works) or email; changing the email needs your recovery code
- **Demo sandboxes**: In production every visitor gets a private, short-lived copy of the data (see [Demo mode](#demo-mode))

## Run it

### With Docker

1. Clone the repository:

   ```bash
   git clone https://github.com/JakubKorytko/EcoCity.git
   cd EcoCity
   ```

1. Run the Docker container:

   ```bash
   docker-compose up --build
   ```

### Without Docker

**Prerequisites:** Node.js (v20 or higher) and SQLite3.

1. Clone the repository:

   ```bash
   git clone https://github.com/JakubKorytko/EcoCity.git
   cd EcoCity
   ```

1. Install the framework (it is not kept in the repo, this copies it into `piglet/`):

   ```bash
   npm run setup
   ```

1. Run the application in development (one shared database, hot reload):

   ```bash
   node pig.mjs
   ```

1. Or run it the way it is deployed (sandboxes enabled):

   ```bash
   node pig.mjs build
   node pig.mjs --prod
   ```

The framework comes from the [`pigletjs`](https://www.npmjs.com/package/pigletjs) package. `npm run setup` copies it into `piglet/` (git-ignored, pinned to one version in `package.json`); there is no `node_modules`.

## Demo mode

In production (`--prod`) the app can be left open to the public without moderation:

- The seeded database is a template. A visitor gets their own copy only when they log in or register, tracked by the `demo` cookie.
- Nothing a visitor writes is visible to anyone else.
- A sandbox is deleted after an hour without requests, or after three hours at most.
- When all sandboxes are taken, or one address holds its limit, the least recently used one is dropped to make room.
- Requests and new sandboxes are rate limited per IP, and each sandbox database has a size cap (`507` when full).

Settings are environment variables (a `.env` file works too, see `.env.example`), defaults in [`server/config.mjs`](server/config.mjs):

<details>
<summary>All settings</summary>

| Variable | Default | Meaning |
| --- | --- | --- |
| `DEMO_SANDBOX` | `1` in prod, off in dev | Force the sandbox on (`1`) or off (`0`) |
| `DEMO_MAX_TENANTS` | `25` | Live sandboxes at once, one `sqlite3` process each |
| `DEMO_TENANT_IDLE_MS` | `3600000` | Idle time before a sandbox is deleted |
| `DEMO_TENANT_MAX_AGE_MS` | `10800000` | Maximum sandbox lifetime |
| `DEMO_TENANT_MAX_PAGES` | `256` | Database size cap in 4 KiB pages |
| `DEMO_API_PER_MINUTE` | `120` | API requests per IP per minute |
| `DEMO_NEW_TENANTS_PER_HOUR` | `5` | New sandboxes per IP per hour |
| `DEMO_TENANTS_PER_IP` | 3 | Live sandboxes one address (IPv6: one `/64`) can hold |
| `DEMO_LOGINS_PER_IP` | `30` | Sign-in attempts per IP per 5 minutes |
| `DEMO_LOGINS_PER_ACCOUNT` | `10` | Sign-in attempts per account per 5 minutes |
| `DEMO_REGISTRATIONS_PER_HOUR` | `10` | New accounts per IP per hour |
| `DEMO_PHOTOS_PER_TENANT` | `6` | Uploaded photos one sandbox can hold, profile photo included |
| `DEMO_REAPER_MS` | `60000` | How often expired sandboxes are removed |
| `DEMO_PASSWORD` | `password123` | Password of the seeded accounts (without sandboxes, set before the database is first created) |
| `GEOCODER_URL` | public Nominatim search | Geocoding endpoint |
| `GEOCODER_USER_AGENT` | EcoCity | How the app identifies itself to the geocoder |
| `SUGGESTER_KEY` | none | Geoapify key for place suggestions; without it the free Photon service is used, which is slower |
| `SUGGESTER_URL` | Geoapify autocomplete | Endpoint the key belongs to |
| `DEMO_TRUST_PROXY` | off | Set to `1` behind a reverse proxy: the client IP is the last `X-Forwarded-For` entry, and `X-Forwarded-Proto: https` marks cookies `Secure` |

</details>

The compose file publishes the port on `127.0.0.1` only. With `DEMO_TRUST_PROXY=1` the app must not be reachable except through the proxy, which has to set `X-Forwarded-For`.

Behind a reverse proxy, forward the original host (nginx: `proxy_set_header Host $http_host;`), otherwise API writes are refused as cross-origin.

With sandboxes on, the seeded accounts use the demo password from `server/database/mockData.mjs`. A production server with `DEMO_SANDBOX=0` gives them random passwords at startup.

Development mode reloads modules on every request, so sandboxes would not survive there. It uses the single shared database instead.

## Accounts

- A new account gets a recovery code, shown once. "Forgot password?" asks for it and issues a new one.
- The seeded demo accounts reset their password through two security questions instead.
- With sandboxes on, the sign-in page offers "Continue as resident" and "Continue as admin".

## Photos and location

- One photo per report: JPEG, PNG or WebP, up to 2 MB. The browser shrinks it before sending and the server decides the type from the bytes and strips metadata.
- Photos are stored with the visitor's sandbox and deleted with it. Without sandboxes they go to `server/database/photos/`; keep it with the database file. The compose file mounts no volume, so add one if that data has to survive the container.
- While you type a place, the text is sent through this server to [Geoapify](https://www.geoapify.com/) (when `SUGGESTER_KEY` is set) or, as a fallback, to the public [Photon](https://photon.komoot.io/) service, which returns suggestions. Results are cached, and requests are debounced and rate limited. A suggestion you pick supplies the coordinates directly.
- A place typed by hand is sent to [Nominatim](https://nominatim.openstreetmap.org/) to find coordinates. Nothing else about the visitor is sent to these services.
- The report page loads a map from openstreetmap.org inside a sandboxed iframe. A place that is not found has no map and no distance.

## Project Structure

```
ecocity/
|-- server/               # Server-side code
|   |-- api/              # API endpoints
|   |-- database/         # Database setup and ORM
|   |-- photos/           # Image cleaning and storage
|   |-- sandbox/          # Per-visitor sandboxes, rate limiting
|   `-- index.mjs         # Server entry point
|-- src/                  # Client-side code
|   |-- components/       # UI components
|   |-- pages/            # Pages
|   |-- public/           # Public assets
|   |-- modules/          # JavaScript modules
|   `-- App.pig.html      # Routing entry point
`-- Pig.html              # Main HTML file
```

## API Endpoints

<details>
<summary>All endpoints</summary>

- `GET /api/reports?q=&status=&week=1&mine=1&page=&size=` - One page of reports, newest activity first. Search, filters and paging run in SQL (`size` up to 50, default 10); the reply is `{items, page, totalPages, total, size}`
- `GET /api/reports?id=` - One report with its author and status history
- `GET /api/stats` - Report and comment counts, plus your own when signed in
- `POST /api/reports` - Create a report (signed in)
- `PATCH /api/reports` - Edit a report (author or admin); `status` is admin only
- `DELETE /api/reports` - Delete a report with its comments and photo (author or admin)
- `GET /api/photos?name=` - Read an uploaded photo
- `POST /api/photos?reportId=` - Upload a photo, the image as the raw body (author or admin)
- `DELETE /api/photos?reportId=` - Remove a photo (author or admin)
- `POST` / `DELETE /api/photos?avatar=1` - Set or remove your profile photo
- `PATCH /api/profile` - Change your name, or your email with the recovery code (a used code is replaced and the new one returned)
- `GET /api/comments?reportId=` - Comments of a report with their authors
- `POST /api/comments` - Add a comment to a report (signed in)
- `POST /api/register` - Create an account and start a session
- `POST /api/login` - Authenticate a user
- `POST /api/demo-login` - Sign in as the demo resident or admin (sandboxes only)
- `POST /api/recovery-options` - How an account resets its password
- `POST /api/recover` - Set a new password with a recovery code or security answers
- `POST /api/logout` - End a user session
- `POST /api/session` - Whether sandboxes are on, and the signed-in user if any
- `GET /api/places?q=` - Place suggestions for the location field (signed in)

</details>

## Technologies

- **Frontend**: Custom UI framework with HTML components
- **Backend**: Node.js with custom server implementation
- **Database**: SQLite with custom ORM
- **Authentication**: HttpOnly session cookie
- **Geolocation**: Geoapify and Photon (suggestions), OpenStreetMap Nominatim (geocoding) and embedded maps

## Security

- Passwords, recovery codes and security answers are hashed before storage
- The session cookie is `HttpOnly` and `SameSite=Lax`
- In demo mode a session lasts as long as its sandbox (at most three hours)
- HTTPS recommended for production use

## License

[MIT License](LICENSE)

**Font Awesome icons are used in this project, check out their [license](https://fontawesome.com/license/free) for more details.**

Demo photos come from Wikimedia Commons under their own licenses, listed in [CREDITS.md](src/public/images/reports/CREDITS.md).
