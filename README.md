# BlazeZoneX

A working, independent Free Fire community MVP. The server renders HTML and uses a real SQLite database. There are no runtime npm dependencies, external API calls, seed activity, or payment features.

## Start locally

Requires Node.js 22.13+ (SQLite support). Run `npm start` and open `http://localhost:3000`. A new database is created automatically. Sign up once as an organizer and once as a player (use different browsers or a private window for simultaneous sessions). Create and publish a draft as the organizer, then join it as the player. Dates entered in forms are India Standard Time.

Run `npm run lint` for a JavaScript syntax check and `npm test` for real HTTP/SQLite integration tests. See [delivery and deployment notes](docs/DELIVERY.md) for the schema, security model, test coverage and launch gaps.
