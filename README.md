# ORQLAND — Orders, Delivery, Service bookings & Rentals modules

> **Demo branch** (`demo/delivery-agent-walkthrough`) — not for merging. It keeps the `[HOST SHIM]` files so everything runs standalone, and adds a guided delivery-agent demo with an editable workspace location and a GPS simulator. Start with **[DEMO.md](DEMO.md)**.

| Path | What it is |
|---|---|
| `docs/SCHEMA_DESIGN.md` | Database design: 22 approved tables, proposed additions (§11, §12) and the order-lifecycle round — timing, recall, workspace admins, service bookings, sessions, rentals (§13, pending approval). No changes to existing tables. ER diagram, lifecycles, open questions |
| `docs/GUIDE_COVERAGE.md` | Each requirement of the reference guide, the Figma rounds, the feedback list and `Order_lifecycle.pdf` → where it is implemented |
| `docs/screenshots/` | 55 screens: workspace operations console (01–10), Orqland Run on a phone (11–28), Figma order management (30–40), geofenced pickup and camera-only proof photo (41–44), order lifecycle round — delayed orders, recall and pickup verification, stages and fulfilment time, service booking cards, sessions, slots, rentals, settings, customer pickup code and proposals, GPS gate, four delivery types (45–56) |
| `MERGE_GUIDE.md` | Step-by-step merge into your main repos |
| `copy-to-main.sh` | Copies only the module files (never overwrites; `--update` for repos that merged an earlier round) |
| `orqland-engine/` | NestJS 11 + GraphQL + Drizzle module code: `src/modules/{orders,delivery,bookings,rentals,realtime,maps}`, schema files, config, migrations `0001`–`0005`, unit + e2e tests |
| `orqland-web/` | Next.js 16 module code: `features/dashboard/{orders,delivery,bookings,rentals,common}` (order cards, delivery operations console, service bookings with sessions and slots, rentals, live updates over Socket.IO), `features/orqlandRun` (mobile Run app), `features/myOrders` and `features/myBookings` (customer), shared primitives in `components/ui` (Mapbox `map-view`), 7 route pages |

## What changed in the order-lifecycle round

- **Orders:** four delivery types (standard, scheduled delivery, pickup with OTP, scheduled pickup); scheduled orders stay in Upcoming until an hour before; remaining time on every card and **Delayed by X minutes** in red (time set at Start Preparation from per-product preparation times + assignment + handover + Mapbox travel time); automatic stage timestamps in the workspace timezone; DELAYED queue and summary.
- **Delivery:** partners at capacity can't be chosen; own-staff delivery with name + phone and **Order Completed**; agents decline before accepting but can't cancel after; only the workspace recalls a live delivery → the agent returns the goods (geofenced) → reassign or cancel with a free-text reason; GPS required to go online.
- **Service bookings:** appointments at the provider's or customer's location, dine-in and consulting (slot or requested time, Remaining Time ring, propose a new date/time with Accept / Decline on both sides); events, workshops and online sessions (reminders, meeting link mandatory one hour before).
- **Rentals:** request → review → handover (pickup or delivery) → active → extension / early closure → return → inspection → completed, with OVERDUE and late fees.
- **Platform:** Firebase Cloud Storage for documents, Socket.IO for GPS and live updates (no 10-second polling), Mapbox for maps and routing, `orqspace_admins` in `assertWorkspaceAccess`.

## Host stand-ins

Earlier rounds included `[HOST SHIM]` files (auth guards, Drizzle provider, existing ORQLAND tables, `package.json`, layouts, UI primitives) so the code could run on its own. They are removed in the last commit of this branch, so the folders hold only what gets merged. `MERGE_GUIDE.md` §2.3 and §3.3 list what your repositories provide in their place.

To run everything standalone — including a guided delivery-agent demo and an editable workspace location for testing the 50 m pickup geofence — use the separate branch `demo/delivery-agent-walkthrough`. It is not meant to be merged.

## Tests (in your engine repo, after merging)

```bash
pnpm test                                               # 60 unit tests
firebase emulators:start --only storage --project demo-orqland &
E2E_DATABASE_URL=postgres://postgres:postgres@localhost:5432/orqland_e2e pnpm run test:e2e   # 82 end-to-end tests
```

`orqland-engine/schema.gql` is the generated GraphQL schema for the whole API.
