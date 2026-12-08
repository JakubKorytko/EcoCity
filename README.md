<img src="./src/public/images/favicon.svg" alt="EcoCity Logo" width="100" height="100" />

# EcoCity

EcoCity is a web application for reporting and monitoring environmental issues. It allows users to submit reports about pollution,
illegal dumping, and other environmental concerns,
and engage with the community through comments and discussions.

## Features

- **User Authentication**: Registration, login and token-based sessions
- **Environmental Reporting**: Submit reports with a title, location and description
- **Interactive Dashboard**: View, edit and update the status of your reports
- **Community Engagement**: Comment on reports and collaborate on solutions
- **Geolocation**: City names for seeded reports are resolved through Nominatim
- **Demo sandboxes**: In production every visitor gets a private, short-lived copy of the data (see [Demo mode](#demo-mode))

## Installation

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

**Prerequisites:** - Node.js (v20 or higher) - SQLite3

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
- When all sandboxes are taken, logging in or registering returns `503` and the rest of the app stays read-only.
- Requests and new sandboxes are rate limited per IP, and each sandbox database has a size cap (`507` when full).

Settings are environment variables, defaults in [`server/sandbox/config.mjs`](server/sandbox/config.mjs):

| Variable | Default | Meaning |
| --- | --- | --- |
| `DEMO_SANDBOX` | `1` in prod, off in dev | Force the sandbox on (`1`) or off (`0`) |
| `DEMO_MAX_TENANTS` | `25` | Live sandboxes at once, one `sqlite3` process each |
| `DEMO_TENANT_IDLE_MS` | `3600000` | Idle time before a sandbox is deleted |
| `DEMO_TENANT_MAX_AGE_MS` | `10800000` | Maximum sandbox lifetime |
| `DEMO_TENANT_MAX_PAGES` | `256` | Database size cap in 4 KiB pages |
| `DEMO_API_PER_MINUTE` | `120` | API requests per IP per minute |
| `DEMO_NEW_TENANTS_PER_HOUR` | `5` | New sandboxes per IP per hour |
| `DEMO_TENANTS_PER_IP` | 3 | Live sandboxes one address can hold |
| `DEMO_TRUST_PROXY` | off | Set to `1` behind a reverse proxy to read the client IP from `X-Forwarded-For` |

Behind a reverse proxy, forward the original host (nginx: `proxy_set_header Host $http_host;`), otherwise API writes are refused as cross-origin.

With sandboxes on, the seeded accounts use the demo password from `server/database/mockData.mjs`. A production server with `DEMO_SANDBOX=0` gives them random passwords at startup.

Development mode reloads modules on every request, so sandboxes would not survive there. It uses the single shared database instead.

## Project Structure

```
ecocity/
├── server/               # Server-side code
│   ├── api/              # API endpoints
│   ├── database/         # Database setup and ORM
│   ├── sandbox/          # Per-visitor sandboxes, rate limiting
│   └── index.mjs         # Server entry point
├── src/                  # Client-side code
│   ├── components/       # UI components
│   ├── pages/            # Pages
│   ├── public/           # Public assets
│   ├── modules/          # JavaScript modules
│   └── App.pig.mjs       # Routing entry point
└── Pig.html              # Main HTML file
```

## Database Schema

![Database Schema](./server/database/ERD.png)

## API Endpoints

- `GET /api/reports` - Get all reports
- `POST /api/reports` - Create a report (signed in)
- `PATCH /api/reports` - Edit a report or change its status (author or admin)
- `GET /api/comments` - Get comments for a report
- `POST /api/comments` - Add a comment to a report (signed in)
- `GET /api/users` - Get users details
- `POST /api/register` - Create an account and start a session
- `POST /api/login` - Authenticate a user
- `POST /api/logout` - End a user session
- `POST /api/session` - Get session information & verify user authentication (empty `{}` for guests)

## Technologies

- **Frontend**: Custom UI framework with HTML components
- **Backend**: Node.js with custom server implementation
- **Database**: SQLite with custom ORM
- **Authentication**: Token-based session management
- **Geolocation**: Integration with OpenStreetMap Nominatim API

## Security

- Passwords are hashed before storage
- In demo mode a session lasts as long as its sandbox (at most three hours)
- HTTPS recommended for production use

## License

[MIT License](LICENSE)

**Font Awesome icons are used in this project, check out their [license](https://fontawesome.com/license/free) for more details.**
