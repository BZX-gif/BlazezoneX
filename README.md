# BlazeZoneX

A working, independent Free Fire community platform: free tournaments, public standings, squads and community. The server renders fast, dependency-free HTML over a real SQLite database with no seed activity or payment functionality in production. For Vercel with durable data, see [Supabase deployment](docs/SUPABASE.md).

## Start locally

Requires Node.js 22.13+ (SQLite support). Run `npm ci` followed by `npm start` and open `http://localhost:3000`. A new database is created automatically. Sign up once as an organizer and once as a player (use different browsers or a private window for simultaneous sessions). Create and publish a draft as the organizer, then join it as the player. Dates entered in forms are India Standard Time.

To review the product with realistic sample content (demo tournaments, squads, rankings and posts), run `npm run seed:demo` — it is safe to re-run and touches only clearly labeled `demo-*` rows. Demo accounts sign in with password `blaze-demo-2026`.

## Performance

HTML is generated in-memory and served compressed (brotli/gzip negotiated per request). Static assets are cached in memory with strong `ETag` revalidation and year-long `immutable` caching behind content-hash URLs (`/style.css?v=…`). JavaScript is deferred and non-blocking; there are no third-party fonts, trackers or client frameworks.

## Quality

Run `npm run lint` for a JavaScript syntax check and `npm test` for real HTTP/SQLite/Postgres integration tests. See [delivery and deployment notes](docs/DELIVERY.md) for the schema, security model, test coverage and launch gaps.
