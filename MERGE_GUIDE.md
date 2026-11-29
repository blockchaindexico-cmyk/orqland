# Merge guide — Orders, Delivery, Bookings & Rentals modules → ORQLAND

Built to your documented structure: NestJS `src/modules/<feature>/{dto/{inputs,types,enums},resolvers,services,helpers}` and Drizzle schemas in `src/infrastructure/database/schema/` (engine), and `src/features/<feature>/{components,graphql,hooks,services,types}` with Next.js App Router route groups (web).

**Status:** schema approved by the Core Engine Architecture team (review of 3 Nov 2026) with minor alignments — all applied; see `docs/SCHEMA_DESIGN.md` §10. The gap-closure round (licence images, disconnect requests, statements, notification preferences) adds three tables and a few nullable columns, isolated in migration `0002` and flagged **pending approval** in §11 of the schema doc. The order-cards round (Figma order management: preparation timer, scheduled orders, cancel requests, returns, refunds, invoices) adds only nullable columns on the module's own `orders` and `delivery_files` tables in migration `0003` — **pending approval**, §12. The order-lifecycle round (feedback + `Order_lifecycle.pdf`: delivery types, timing and DELAYED, recall, workspace admins, **service bookings, sessions and rentals**) adds migrations `0004` and `0005` — new tables and nullable / defaulted columns only, **pending approval**, §13. Merge target: `dev`.

**Host stand-ins removed.** Earlier rounds shipped `[HOST SHIM]` files (auth guards, Drizzle provider, existing tables, UI primitives, layouts, `package.json`) so the harness could run on its own. They are deleted in the last commit of this branch: the folders now contain only module code, and §2.3 / §3.3 list exactly what your repos must provide. To run the standalone harness, check out the commit before *"Remove [HOST SHIM] files"* (or the separate demo branch).

Already merged an earlier round? Run the copy script with `--update` (below) and apply only the steps marked **new in the lifecycle round**.

---

## 1. Copy the new files (274 files)

```bash
./copy-to-main.sh /path/to/orqland-engine /path/to/orqland-web
```

The script only adds files. If a file already exists it prints `CONFLICT` and leaves yours alone. If you merged an earlier round, commit first and run `./copy-to-main.sh --update …`: files of these modules that changed are replaced (`UPDATED`); shared UI primitives that may collide with yours (`table`, `panel`, …) and all host files are still never touched.

| Repo | New files |
|---|---|
| engine (161) | `src/modules/{orders,delivery,bookings,rentals,realtime,maps}/**` (including unit + e2e specs); five schema files in `src/infrastructure/database/schema/` — `orders.schema.ts`, `delivery-management.schema.ts`, `delivery-support.schema.ts`, `service-bookings.schema.ts`, `rentals.schema.ts`; `src/config/{orders,delivery,bookings,maps}.config.ts` (all env access); `src/core/utils/{db-executor,firebase-app,gql-enum,money,public-codes,workspace-access}.ts` |
| web (113) | `src/features/dashboard/{common,orders,delivery,bookings,rentals}/**` (the Orders page cards live in `orders/components/cards/`, live updates in `common/realtime/`), `src/features/orqlandRun/**`, `src/features/myOrders/**`, `src/features/myBookings/**`, 7 route pages, `src/styles/ops-theme.css`, `src/styles/order-cards.css`, `src/components/ui/map-view.tsx` (Mapbox GL) and eight new primitives in `src/components/ui/` (`status-dot`, `metric`, `timeline`, `table`, `panel`, `underline-tabs`, `form-field`, `bar-chart`) |

Migrations are not copied (§2.7) and the engine `.env.example` is a reference (§2.6).

---

## 2. Engine (orqland-engine)

### 2.1 Export the new schemas

Append to `src/infrastructure/database/schema/index.ts`:

```ts
// ── Orders, Delivery, Bookings & Rentals modules ──
export * from './orders.schema';
export * from './delivery-management.schema';
export * from './delivery-support.schema';
export * from './service-bookings.schema'; // new in the lifecycle round
export * from './rentals.schema';          // new in the lifecycle round
```

### 2.2 Point the schema imports at your existing tables

Each of the five schema files starts with a short block marked *Existing ORQLAND tables*. Fix those paths and export names if yours differ (for example if `orqspaces` or `deliveryAgents` live in another file):

| File | Imports |
|---|---|
| `orders.schema.ts` | `orqListings, orqListingVariants` ← `./listings.schema`; `orqspaces` ← `./orqspaces.schema`; `orqUserAddresses, orqUsers` ← `./users.schema` |
| `delivery-management.schema.ts` | `deliveryAgents` ← `./delivery-agents.schema`; `orqspaces` ← `./orqspaces.schema`; `orqUsers` ← `./users.schema` |
| `delivery-support.schema.ts` | `orqUsers` ← `./users.schema` |
| `service-bookings.schema.ts` | `orqListings` ← `./listings.schema`; `orqspaces` ← `./orqspaces.schema`; `orqUsers` ← `./users.schema` (+ enums from `./orders.schema`) |
| `rentals.schema.ts` | `orqListings, orqListingVariants` ← `./listings.schema`; `orqspaces` ← `./orqspaces.schema`; `orqUsers` ← `./users.schema` (+ enums from `./orders.schema`) |

`delivery_agent_assignments` (the legacy mapping kept in sync) is used from the services through `@/infrastructure/database/schema`, so it only needs to be exported from your `index.ts`, as it already is.

The services also use these **column property names** on your tables. Rename them in the code if yours differ:

| Table | Properties used |
|---|---|
| orq_users | `id, orqUserId, firebaseUid, displayName, fname, lname, phone, email, avatar, roles (enum array), accountStatus` |
| orq_user_addresses | `id, userId, recipientName, recipientPhone, doorNo, street, landmark, city, district, state, country, pincode, latitude, longitude` |
| orqspaces | `id, name, ownerId` |
| orq_listings | `id, ownerId, orqspaceId, listingType, title, images, basePrice, gstPercentage, totalPrice, hasVariants, status, isPublic` — bookings use `listingType = 'SERVICE'`, rentals `'RENTAL'` (adjust in `service-offerings.service.ts` / `rental-offerings.service.ts` if your enum values differ) |
| orq_listing_variants | `id, listingId, type, sku, basePrice, gstPercentage, totalPrice, inventoryMode, remainingQuantity, variantStatus` |
| delivery_agents | `userId, vehicleNumber, updatedAt` |
| delivery_agent_assignments | `deliveryAgentUserId, orqspaceId, assignedAt, revokedAt` |

### 2.3 Verify the core imports

The modules import exactly these from your core:

| Import | Expected |
|---|---|
| `@/infrastructure/database/drizzle.module` | `DRIZZLE` injection token and `DrizzleDB` type (`NodePgDatabase<typeof schema>`) |
| `@/core/guards/gql-auth.guard` | `GqlAuthGuard`, which sets `req.user` |
| `@/core/decorators/current-user.decorator` | `CurrentUser` decorator plus an `AuthUser` type with **`id` = orq_users.id (uuid)** and **`roles: string[]`** |
| `@/core/guards/roles.guard`, `@/core/decorators/roles.decorator` | `RolesGuard`, `Roles(...)`. Used only on the platform-admin mutations |
| `@/core/guards/http-auth.guard` | `HttpAuthGuard` for REST controllers — verifies the Firebase ID token and sets `req.user` (same `AuthUser` shape). Used only by `DeliveryFilesController` (document upload/download). If your REST guard has another name, change the one import in `modules/delivery/controllers/delivery-files.controller.ts` |

**Socket authentication (new in the lifecycle round).** `RealtimeModule` verifies the token sent in the Socket.IO handshake (`auth.token`, the same `Bearer` value as GraphQL) with `FirebaseSocketTokenVerifier`: Firebase Admin `verifyIdToken`, then the ACTIVE `orq_users` row by `firebase_uid`, producing the same `AuthUser`. If your users are resolved differently, pass your own class: `RealtimeModule.forRoot({ tokenVerifier: MySocketTokenVerifier })` (implements `verify(token): Promise<AuthUser | null>` from `modules/realtime/realtime.types.ts`).

If a name differs, list every place it's used:

```bash
grep -rn "@/core/\|drizzle.module" src/modules/{orders,delivery,bookings,rentals,realtime,maps}
```

GraphQL field resolvers read `context.req.user`, so your `GraphQLModule` context must expose `req`. Nest's default does.

### 2.4 Register the modules

In `app.module.ts`:

```ts
import { ScheduleModule } from '@nestjs/schedule';
import { MapsModule } from './modules/maps/maps.module';
import { RealtimeModule } from './modules/realtime/realtime.module';
import { OrdersModule } from './modules/orders/orders.module';
import { DeliveryModule } from './modules/delivery/delivery.module';
import { BookingsModule } from './modules/bookings/bookings.module';
import { RentalsModule } from './modules/rentals/rentals.module';

imports: [
  /* … */
  ScheduleModule.forRoot(),
  MapsModule,                // new: Mapbox routing / ETA (global)
  RealtimeModule.forRoot(),  // new: Socket.IO /realtime (global) — register once
  OrdersModule,
  DeliveryModule,
  BookingsModule,            // new
  RentalsModule,             // new
]
```

Skip `ScheduleModule.forRoot()` if you already register it. `RealtimeModule.forRoot()` also registers an app-wide interceptor that holds realtime events until the request that caused them has finished, so clients never see a change that was rolled back. Optionally add the config factories to your `ConfigModule.forRoot({ load: [/* … */, ordersConfig, deliveryConfig, bookingsConfig, mapsConfig] })` (default exports of `src/config/*.config.ts`) so the values are also available through `ConfigService`; the modules read them directly, so this is not required.

Socket.IO runs on the same HTTP server as GraphQL (Nest's default `IoAdapter`, namespace `/realtime`). If the engine runs as **more than one instance**, add a shared adapter (e.g. `@socket.io/redis-adapter`) in `main.ts` so an event emitted on one instance reaches clients connected to another; without it, clients only receive events emitted by the instance they are connected to (and see other changes on their next refetch).

### 2.5 Dependencies

```bash
pnpm add @nestjs/schedule firebase-admin @nestjs/websockets @nestjs/platform-socket.io socket.io
pnpm add -D socket.io-client   # e2e tests only
```

`firebase-admin`, `@nestjs/websockets`, `@nestjs/platform-socket.io` and `socket.io` are new in the lifecycle round (`firebase-admin` is likely already present for your auth guard). `class-validator`, `class-transformer`, `drizzle-orm` and `@nestjs/platform-express` (which brings `multer`, used for document uploads) are presumably already in your repo. Mapbox is called over `fetch` — no SDK.

### 2.6 Environment

See `orqland-engine/.env.example`. Required:

| Variable | Purpose |
|---|---|
| `DA_ENCRYPTION_KEY` | **32-byte key as 64 hex characters** (`openssl rand -hex 32`). AES-256-GCM encryption of licence number, DOB and vehicle number. Validated at first use |
| `DA_FINGERPRINT_SECRET` | ≥ 32 chars. HMAC-SHA-256 key for duplicate-detection fingerprints. **Never rotate without re-fingerprinting** |
| `SUREPASS_API_TOKEN` | Surepass API authentication token |
| `SUREPASS_BASE_URL` | Surepass API base URL. Optionally `SUREPASS_DL_PATH` / `SUREPASS_RC_PATH` |
| `SUREPASS_MODE` | `live` or `mock`. Unset → `mock`, so local development never crashes — **except with `NODE_ENV=production`, where unset means `live`** (see `surepass.client.ts` for the mock rules) |
| `FIREBASE_STORAGE_BUCKET` | **New.** Private bucket for delivery documents (licence/RC photos, proof of delivery, COD proof, ticket attachments, invoices), e.g. `orqland-prod.firebasestorage.app`. Read lazily: the app boots without it, uploads fail until it is set |
| `FIREBASE_PROJECT_ID` + credentials | **New.** `FIREBASE_SERVICE_ACCOUNT_JSON` (JSON or base64 JSON) or Application Default Credentials (`GOOGLE_APPLICATION_CREDENTIALS` / the runtime service account). If your app already initialises the default Firebase Admin app, it is reused (`core/utils/firebase-app.ts`). The service account needs object read/write on the bucket |

Optional, with defaults (all read in `src/config/*.config.ts`):

| Variable | Default | Purpose |
|---|---|---|
| `DELIVERY_UPLOAD_MAX_BYTES` | 8 MB | Upload size limit (`DELIVERY_UPLOAD_DIR` is gone — documents are in Firebase Cloud Storage) |
| `FIREBASE_STORAGE_PREFIX`, `FIREBASE_STORAGE_ENCRYPT` | `orqland/delivery-files/`, `true` | Object name prefix; AES-256-GCM encryption (with `DA_ENCRYPTION_KEY`) before upload |
| `FIREBASE_STORAGE_EMULATOR_HOST` | — | Local development / e2e only: `127.0.0.1:9199` (`firebase emulators:start --only storage --project demo-orqland`) |
| `MAPBOX_ACCESS_TOKEN` | — | **New.** Server-side Mapbox token for the Directions API (travel time and distance in the fulfilment estimate, ETAs). Unset → straight line × 1.3 at `ROUTE_FALLBACK_SPEED_KMPH` (20), labelled as an estimate. `MAPBOX_DIRECTIONS_PROFILE` defaults to `mapbox/driving-traffic` |
| `ORDER_SCHEDULE_LEAD_MINUTES` | 60 | Scheduled orders stay in Upcoming until this long before their time |
| `ORDER_ASSIGNMENT_BUFFER_MINUTES`, `ORDER_HANDOVER_BUFFER_MINUTES`, `ORDER_DEFAULT_TRAVEL_MINUTES` | 5, 5, 20 | Parts of the total fulfilment time (workspace settings override the buffers) |
| `ORDER_DEFAULT_TIMEZONE` | Asia/Kolkata | Timezone for stage times when a workspace has none |
| `ORDER_PICKUP_CODE_SECRET` | `DELIVERY_OTP_SECRET` → `DA_FINGERPRINT_SECRET` | HMAC key for the customer's 4-digit pickup code |
| `DELIVERY_GPS_OFFLINE_AFTER_MINUTES` | 10 | ONLINE agents whose GPS stops updating are set offline |
| `BOOKING_LEAD_MINUTES`, `BOOKING_MIN_NOTICE_MINUTES`, `BOOKING_MAX_ADVANCE_DAYS`, `BOOKING_MAX_PROPOSALS`, `BOOKING_NO_SHOW_GRACE_MINUTES` | 60, 30, 90, 6, 15 | Service bookings: Upcoming → Today, booking notice, horizon, rounds of date/time proposals, no-show grace |
| `SESSION_MEETING_LINK_LEAD_MINUTES`, `SESSION_REMINDER_LEAD_MINUTES` | 60, 60 | Online sessions: meeting link mandatory (and sent) this long before start; automatic reminders |
| `ORDER_PAYMENT_HOLD_MINUTES` | 60 | Unpaid ONLINE orders still `PLACED` after this are cancelled by SYSTEM and their stock released (`0` disables) |
| `ORDER_SLA_ACCEPT_MINUTES`, `DELIVERY_SLA_{ACCEPT,PICKUP,DELIVER}_MINUTES` | 15, 10, 20, 45 | SLA targets on the operations console |
| `DELIVERY_STALE_LOCATION_SECONDS` | 120 | When an agent's position counts as stale |
| `DELIVERY_PICKUP_GEOFENCE_METERS` | 50 | Agent must be this close to the pickup point to confirm pickup |
| `DELIVERY_PICKUP_GEOFENCE_MAX_ACCURACY_M` | 100 | GPS fixes less accurate than this can't confirm pickup |
| `ORDER_DEFAULT_PREPARATION_MINUTES` | 15 | Preparation timer when the workspace doesn't choose one |
| `ORDER_PREPARATION_EXTENSION_MINUTES` | 2 | "+2 Mins" on the preparation timer |
| `ORDER_RETURN_WINDOW_HOURS` | 48 | Returns can be requested this long after delivery / collection (`0` = no limit) |
| `ORDER_MAX_SCHEDULE_DAYS` | 14 | How far ahead a customer can schedule an order |

The web app mirrors four of these for display: `PICKUP_GEOFENCE_M` in `orqlandRun/components/ActiveJob.tsx`, and `DEFAULT_PREP_MINUTES` / `PREP_EXTENSION_MINUTES` / `SCHEDULE_LEAD_MINUTES` in `dashboard/orders/utils/order-display.ts`. Keep them in step if you change the engine values (the engine always enforces its own).

Keep the two secrets in your secret manager. Business-rule overrides (re-KYC months, limits, retention) are listed in `.env.example` with their defaults.

### 2.7 Migration

Run `pnpm run migration:generate` in your repo, so the migration chains onto your own Drizzle snapshot. **Review it before applying.** It must contain only `CREATE TYPE`, `CREATE TABLE`, `CREATE INDEX`, `ADD CONSTRAINT … FOREIGN KEY` and `ADD COLUMN` on the module's **own** tables (36 new tables), plus `ALTER TYPE … ADD VALUE` on the module's own enums (`order_status` += `DELIVERY_RECALLED`, `delivery_task_status` += `RECALLED`) — no `ALTER` or `DROP` on existing ORQLAND tables.

Reference output (generated in the standalone harness, kept for review; the Drizzle snapshots and the stand-in baseline `0000` are not included): `orqland-engine/drizzle/0001_orders_delivery_modules.sql` (the approved 22 tables) `0002_delivery_files_statements_prefs.sql` (the proposed additions: `delivery_files`, `delivery_statements`, `delivery_notification_preferences` and nullable columns for document references and disconnect requests) and `0003_order_cards_prep_cancel_returns.sql` (nullable `orders` columns for the preparation timer, schedule, cancel requests and return pickup; `ORDER_INVOICE` file purpose and `delivery_files.order_id`), **new in the lifecycle round:** `0004_order_lifecycle_timing_recall_admins.sql` (`listing_preparation_times`, `orqspace_admins`, recall enum values, timing / stage columns on `orders`, `delivery_tasks`, `orqspace_delivery_settings`) and `0005_service_bookings_sessions_rentals.sql` (9 tables: `service_offerings`, `service_slots`, `service_sessions`, `service_bookings`, `service_booking_events`, `rental_offerings`, `rental_bookings`, `rental_extension_requests`, `rental_events`). PostgreSQL ≥ 12 is needed for `ADD VALUE` inside the migration transaction. Then:

```bash
pnpm run migration:migrate
```

### 2.8 Integration points to review

| Where | What to decide |
|---|---|
| `core/utils/workspace-access.ts` → `assertWorkspaceAccess` | The single workspace-admin check (review §2.3). **Now:** the workspace owner (`orqspaces.owner_id`) **or** a live row in the new `orqspace_admins` table (owner adds / removes admins under Orders → Settings, `addWorkspaceAdmin` / `removeWorkspaceAdmin`). If your platform already has a workspace-membership model, replace the second query with it — nothing else needs to change |
| `modules/delivery/services/notifications/delivery-notifier.service.ts` → `deliver` | Every notification is already stored for in-app history (`delivery_notifications`). Override `deliver()` to also push / email through your notification channels |
| `modules/orders/helpers/orderable.ts` | `ORDERABLE_LISTING_STATUSES`: set this to the status value(s) your published listings use |
| `modules/orders/services/lifecycle/order-placement.service.ts` | `deliveryFee = 0` until the fee policy (Q-10) is decided |
| `modules/delivery/services/files/delivery-file-storage.ts` → `DELIVERY_FILE_STORAGE` | Document bytes (licence front/back, RC, proof-of-delivery, COD proof, ticket attachments, invoices). **Now bound to `FirebaseCloudStorage`**: private objects in `FIREBASE_STORAGE_BUCKET` under `FIREBASE_STORAGE_PREFIX`, AES-256-GCM encrypted before upload, never public URLs — downloads go through `GET /delivery/files/:id` with its access rules. Keep the bucket's security rules closed to clients (`allow read, write: if false;`); only the engine's service account writes. Bind another class implementing `put/get/remove` if you use a different store |
| `modules/realtime/firebase-socket-token.verifier.ts` | **New.** Socket handshake authentication (§2.3). Allowed origins are reflected (`cors: { origin: true }` in `realtime.gateway.ts`) because authentication is by token, not cookie; restrict them to your web origins if your policy requires |
| `modules/maps/route-estimator.service.ts` | **New.** Mapbox Directions calls (cached per rounded origin/destination). Watch Mapbox usage; without a token the labelled fallback estimate is used |
| `modules/bookings/**`, `modules/rentals/**` notifications | **New.** Booking and rental notifications reuse `DeliveryNotifierService` (stored in `delivery_notifications`, pushed over the socket). Overriding `deliver()` covers them too |
| `delivery_agents.driving_license_image_url` | Set on activation to the engine path `/delivery/files/<licence front id>` (served only to the owner and KYC reviewers). If other parts of your app read this column as a public URL, keep reading it through the engine route |
| Support / safety staffing | Tickets are routed to teams by category (`TEAM_BY_CATEGORY` in `support.service.ts`); emergencies are `URGENT` for team `SAFETY`. Align team names with your support org |

---

## 3. Web (orqland-web)

### 3.1 Routes and navigation

The route pages were placed at:

| Page | File | URL |
|---|---|---|
| Order Management | `app/(protected)/(dashboard)/orders/page.tsx` | `/orders` |
| Delivery Management | `app/(protected)/(dashboard)/delivery/page.tsx` | `/delivery` |
| Orqland Run (6 screens via `?tab=`) | `app/(protected)/(account_center)/orqland-run/page.tsx` | `/orqland-run` |
| Customer — My orders | `app/(protected)/(account_center)/my-orders/page.tsx` | `/my-orders` |
| **New:** Service bookings (requests, upcoming, today, sessions, services & slots) | `app/(protected)/(dashboard)/bookings/page.tsx` | `/bookings` |
| **New:** Rentals | `app/(protected)/(dashboard)/rentals/page.tsx` | `/rentals` |
| **New:** Customer — My bookings (bookings, proposals, rentals) | `app/(protected)/(account_center)/my-bookings/page.tsx` | `/my-bookings` |

- Point the sidebar items **"My Orders / Bookings"** → `/orders` and **"Delivery"** → `/delivery`; add **"Bookings"** → `/bookings` and **"Rentals"** → `/rentals` (or tabs under the existing item).
- Point the account centre's **"Orqland Run"** item → `/orqland-run`, and the buyer's orders entry (e.g. **"My Activity"**) → `/my-orders`; add **"My bookings"** → `/my-bookings`.
- **Checkout:** on your listing / cart page, open `<CheckoutSheet open lines={cartLines} onOpenChange={…} />` from `features/myOrders/components/CheckoutSheet.tsx`, where `lines` are `{ listingId, variantId?, quantity, title, variantLabel?, unitTotalPrice, orqspaceName? }`. Prices are re-computed on the server. The sheet offers the four delivery types (standard, scheduled delivery, pickup, scheduled pickup).
- **Booking and renting (new):** on a workspace's SERVICE / RENTAL listing page, open `<BookServiceSheet open orqspaceId={…} onOpenChange={…} onBooked={…} />` from `features/myBookings/components/BookServiceSheet.tsx`. It loads the workspace's bookable services, open slots, published sessions and rentable items itself: slot booking, an instant / requested time window, seats in an event / workshop / online session, or a rental period with handover and return method. The customer then follows them on `/my-bookings`.
- If you use other paths, move the page files and update `DELIVERY_PAGE_HREF` in `features/dashboard/orders/components/OrderActions.tsx`.

### 3.2 Active workspace

`features/dashboard/common/hooks/useActiveOrqspaceId.ts` is the one adapter you need to rewrite. Return the current workspace's **orqspaces.id (UUID)** from your existing workspace store or context.

### 3.3 Shared client and UI primitives

- `@/lib/graphqlClient` must export `graphqlClient` (a `graphql-request` `GraphQLClient` that attaches the Firebase token). If yours is named differently, update the `services/*.service.ts` files and the bookings / rentals hooks (`grep -rn "@/lib/graphqlClient" src/features`).
- `@/lib/authToken` must export `getAuthorizationHeader(): Promise<string>` (e.g. `` `Bearer ${await auth.currentUser!.getIdToken()}` `` from your Firebase setup) and `ENGINE_ORIGIN` (the engine URL without `/graphql`). Used by `features/dashboard/common/services/delivery-files.service.ts` (document upload/download) and — **new** — `features/dashboard/common/realtime/socket.ts`, which opens one Socket.IO connection to `${ENGINE_ORIGIN}/realtime` and sends the same header in the handshake (refreshed on reconnect).
- **Live updates (new).** `useRealtimeInvalidate` / `useLiveLocations` (`features/dashboard/common/realtime/useRealtime.ts`) subscribe to rooms and invalidate the TanStack Query keys of the screen; every hook keeps a slow fallback interval that only runs while the socket is disconnected. Your app must render these screens inside a `QueryClientProvider` (as before).
- Existing shadcn-style components used from `@/components/ui/`: `button` (variants `default | outline | ghost | destructive`, sizes `sm | icon`, `asChild`), `input`, `textarea`, `dialog`, `sheet`, `switch`, `skeleton`, plus `cn()` from `@/lib/utils`. If one is missing, add the standard shadcn/ui version (`pnpm dlx shadcn@latest add button input textarea dialog sheet switch skeleton`).
- New primitives (copied by the script, only if you don't already have a file with that name): `status-dot` (state = dot + text label), `metric` (compact metric strip), `timeline`, `table` (compact data table), `panel` (`Panel`, `SectionLabel`, `EmptyState`, `ErrorNote`), `underline-tabs`, `form-field` (`FormField` with `aria-invalid`/`aria-describedby`, `Select`), `map-view` (Mapbox GL JS), `bar-chart` (`BarChart`, `Meter`).
- **Visual style — guide §11 "Design direction".** The Orders, Delivery, Run and My-orders screens use minimal black / white / neutral surfaces, strong type hierarchy, compact tables, one status-dot vocabulary, map-focused live views and timeline details. The palette is scoped by the `ops-theme` class (`src/styles/ops-theme.css`, imported by the four page components and set on their dialogs/sheets), which remaps the standard tokens (`--primary`, `--border`, `--muted`, `--success`, `--warning`, `--destructive`…) **inside those screens only** — the rest of your app keeps its brand colours, and the sidebar/header are untouched.
- Maps (**changed: Leaflet → Mapbox**): `components/ui/map-view.tsx` uses Mapbox GL JS with `NEXT_PUBLIC_MAPBOX_TOKEN` (a *public* token — restrict it to your domains in the Mapbox account) and `NEXT_PUBLIC_MAPBOX_STYLE` (default `mapbox://styles/mapbox/light-v11`); routes are drawn from the Mapbox Directions API. Without a token the map shows a neutral grid so markers and routes stay readable. Remove `NEXT_PUBLIC_MAP_TILE_URL` / `NEXT_PUBLIC_MAP_ATTRIBUTION` if you set them for the earlier Leaflet version.

### 3.4 Dependencies

```bash
pnpm add mapbox-gl socket.io-client @radix-ui/react-dialog @radix-ui/react-switch @radix-ui/react-slot @tanstack/react-query graphql-request react-hook-form @hookform/resolvers zod zustand lucide-react
pnpm remove leaflet @types/leaflet   # only if you merged the earlier Leaflet version
```

Most of these already exist in your repo; `mapbox-gl` and `socket.io-client` are new in the lifecycle round. `zustand` is used only by the `useActiveOrqspaceId` adapter you rewrite in §3.2.

---

## 4. Verify after merging

```bash
cd orqland-engine && pnpm run build && pnpm test
```

End-to-end specs (`src/modules/{orders,delivery,bookings,rentals}/**/*.e2e.spec.ts`) need a PostgreSQL database whose name ends in `_e2e` — the harness drops and recreates it and refuses any other name — and, **new in the lifecycle round**, the Firebase Storage emulator for document uploads (`firebase emulators:start --only storage --project demo-orqland`; `src/modules/orders/testing/e2e-env.ts` points the engine at `127.0.0.1:9199`). Point `E2E_DATABASE_URL` at the database and use the e2e settings from `test/jest-e2e.json` (test regex, `@/` mapper, `setupFiles`, 60 s timeout) with a script like `"test:e2e": "jest --config ./test/jest-e2e.json --runInBand --forceExit"`:

```bash
E2E_DATABASE_URL=postgres://postgres:postgres@localhost:5432/orqland_e2e pnpm run test:e2e
```

Exclude `*.e2e.spec.ts` from the unit-test run (`testPathIgnorePatterns`). The harness boots your `AppModule`, seeds its fixtures straight into your existing tables, and sends `Bearer dev:<user id>` tokens over HTTP and in the Socket.IO handshake: swap `call()`, `uploadRaw()` and `downloadFile()` in `src/modules/orders/testing/e2e-harness.ts` (and the `io(...)` handshake in `delivery/lifecycle.e2e.spec.ts`) for your test-token helper, and give the test app a socket verifier that accepts it (`RealtimeModule.forRoot({ tokenVerifier })`).

```bash
cd orqland-web && pnpm run build
```

Then walk through the flow:

1. User → Orqland Run → Register: licence number + date of birth + **licence front/back photos**, vehicle + optional RC photo, consent (with `SUREPASS_MODE=mock` locally) → status **Active**.
2. Workspace → Delivery operations → Settings: set the pickup point → Agents: search an Orq ID, invite with a ₹/km rate.
3. Agent → Run → Workspaces: accept the invitation → Home: go **Online** — refused until location is on and a fresh GPS fix arrives (the GPS chip turns on; positions now stream over the socket).
4. Customer places a COD order → Orders (summary cards, tabs All · Processing · Ongoing · Upcoming · Completed · Cancelled · Support): **Accept** on the new-entry card → **Start Preparation** with a time (the card moves to Processing and the ring timer starts; it blinks red when time runs low, “+2 Mins” extends it) → choose a delivery partner **on the processing card** (auto or a named agent; agents at capacity are greyed out) while the order is still being prepared — or **Deliver with own staff** with a name and phone number. Every active card shows the remaining time, or **Delayed by X minutes** in red.
5. Agent → Run → Deliveries: accept the request (countdown, estimate) → heading to pickup → **Confirm pickup is only enabled within 50 m of the workspace** and only once the workspace marks the order prepared → start trip → Complete: customer code, **proof photo from the live camera** (no file picker), cash collected (and UPI proof if not cash).
6. Workspace → Orders → the order card shows “On the way” → **Track** opens the order view with the live map (agent position, recorded route, distance, ETA) — the same live view stays available under Delivery operations → COD: record the handover → the order shows **Paid** → Costs & statements: approve the earning, mark paid.
7. Agent → Run → Earnings: statement + CSV, dispute an earning → it shows **Under review** in Costs. Workspaces: request a disconnection while a delivery is active → it completes automatically after the delivery.
8. Customer → My orders: progress, the 4-digit delivery code and the timeline.
9. **Lifecycle round.** Workspace → Orders → an order out for delivery → **Cancel** asks to recall first: the agent's Run app shows **Return to workspace**, confirmed within 50 m → the order shows *Returned* → **Reassign** or **Cancel order** with a free-text reason (shown to the customer). A pickup order: the customer taps **I'm at the shop** → the workspace enters the customer's pickup code (or order number). A scheduled order stays in Upcoming until an hour before. The order view shows the stage timeline in the workspace timezone and the fulfilment-time breakdown. Settings: per-product preparation times and workspace admins.
10. Workspace → Bookings → Services & slots: configure a service (type, duration, slot / request booking) and publish slots → Customer → your listing page with `BookServiceSheet`: book a slot or request a time → Workspace: the request card → **Accept**, or **Req time change** with a new date/time → the customer accepts / declines on My bookings → Start preparation (ring timer) → … → Complete. Sessions: create an online session → publish → bookings → add the meeting link (mandatory an hour before) → send reminders → start → complete.
11. Workspace → Rentals: rental request → Accept → Handover (or Start delivery) → Active → the customer requests an extension → Approve → the rental passes its return time → **Overdue** with the late fee → Return → Inspection → Completed.

The end-to-end specs run this flow and the integrity rules (oversell, duplicate KYC, private document access, limits, atomic accept, disconnect requests, statements, payment hold, cancellations) against PostgreSQL: `src/modules/orders/orders.e2e.spec.ts` and `src/modules/delivery/delivery.e2e.spec.ts` (lifecycle round: `delivery/lifecycle.e2e.spec.ts`, `bookings/bookings.e2e.spec.ts`, `rentals/rentals.e2e.spec.ts` — 60 unit + 82 e2e tests in total).

---

## 5. Not included / pending decisions

- Customer re-schedule requests on **product** orders (“Buyer requested for a re-schedule … Accept / Decline”): service bookings now have propose / accept / decline in both directions; scheduled product orders still change only by cancelling and re-ordering.
- Payments for bookings and rentals: recorded manually (`markBookingPaid`, `markRentalPaid`); the rental deposit is shown and stored but collected and refunded outside the system; no gateway yet.
- Payment gateway (manual and COD only, per your choice). `OrderPaymentsService.record()` is the single hook a gateway webhook needs.
- Mapping: Mapbox (GL JS on the web, Directions API in the engine) for maps, routes and travel times; without tokens both fall back to labelled estimates. Turn-by-turn navigation still opens Google Maps directions in the Run app. Multi-stop route optimisation is not built.
- Statement PDF: statements export as CSV (and a share summary); a PDF layout can be added once branding is agreed.
- Approval of the proposed tables in `docs/SCHEMA_DESIGN.md` §11 and of migrations `0004` / `0005` (§13).
- Open business questions Q-1 … Q-15 in `docs/SCHEMA_DESIGN.md` §8. Each has a working default.
