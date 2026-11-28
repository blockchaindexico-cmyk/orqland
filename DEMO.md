# Delivery agent demo (demo branch — do not merge)

This branch (`demo/delivery-agent-walkthrough`) is the order-lifecycle feature branch **before** the `[HOST SHIM]` files were removed, plus a demo layer. It runs on its own so you can present the delivery-agent app end to end and test the 50 m pickup area. Nothing here is meant for the main repositories: demo-only code is marked `[DEMO]`, and `copy-to-main.sh` must not be run from this branch.

![Workspace location editor](docs/screenshots/demo/01-workspace-location-editor.png)

## What it adds

| | Where |
|---|---|
| **Delivery demo page** — workspace on the left, a live Orqland Run phone (acting as the agent) on the right | `/demo` (first item in the dashboard sidebar) · `orqland-web/src/features/demo/DemoPage.tsx` |
| **Edit the workspace (restaurant) location** — click the map or drag the pin, use your current location, presets, or type coordinates; the green ring is the 50 m pickup area. The customer's drop-off point can be moved the same way | Demo page, step 1 · also under Delivery → Settings → Pickup point · `features/demo/LocationPicker.tsx` |
| **Demo GPS in Orqland Run** — at the workspace, 30 m away (inside), 200 m away (outside), 1.5 km away, drive to the workspace, drive to the customer, or the phone's real GPS. The simulated position goes through the normal app: going online, the live map, location pings and the engine's geofence check | “Demo GPS” pill in the Run app; buttons on the demo page step 3 · `features/demo/demoGeolocation.ts`, `DemoGpsPanel.tsx` |
| **One-click setup** — registers both demo agents (mock KYC), connects them to the workspace, sets a pickup point and a 5-minute offer timeout | “Set up demo agents” · `orqland-engine/src/demo/` (`demoPrepareAgents`) |
| **Send a delivery** — the customer places a cash-on-delivery order, the workspace accepts and starts preparing, the delivery is offered to the chosen agent (or auto-assigned) | “Send a delivery to …” (`demoSendDelivery`) |
| Customer's delivery code shown on the demo page, **sample proof photo** for laptops without a camera, **Reset demo** (cancels unfinished demo orders and deliveries) | Demo page · `CameraCapture.tsx` (“Demo: use a sample photo instead”) |
| **No Firebase needed** — without `FIREBASE_STORAGE_BUCKET` (or with `DEMO_FILE_STORAGE=local`) documents and photos are encrypted to `.data/demo-uploads` | `orqland-engine/src/demo/local-demo-file-storage.ts` |

The demo endpoints (`demoStatus`, `demoPrepareAgents`, `demoSendDelivery`, `demoSetCustomerLocation`, `demoReset`) answer only with `DEMO_MODE=true` and only for the seeded workspace owner (agents can read the map points, never the delivery code).

## Run it

Needs Node 20+, pnpm and PostgreSQL 16.

```bash
cd orqland-engine
pnpm install
cp .env.example .env        # DEMO_MODE=true and DEMO_FILE_STORAGE=local are already set
pnpm run migration:migrate
pnpm run seed:dev
pnpm run build
pnpm run start:prod         # http://localhost:4000/graphql
```

```bash
cd orqland-web
pnpm install
cp .env.example .env.local  # add NEXT_PUBLIC_MAPBOX_TOKEN for street maps (optional)
pnpm run build
pnpm run start              # http://localhost:3000/demo
```

Choose **Dev: Shaju (workspace owner)** in the header if the page asks for it.

**Mapbox.** Without tokens the maps are a metre grid (fine for the 50 m test). For street maps and search, set `NEXT_PUBLIC_MAPBOX_TOKEN` (public token, web) and `MAPBOX_ACCESS_TOKEN` (engine, travel times), then rebuild the web app.

## Demo script (about 5 minutes)

1. **Workspace location** — click the map (or “Use my current location”) and **Save**. The ring shows the 50 m pickup area.
2. **Set up demo agents** → both show *KYC Active · Connection Active*.
3. In the phone: **Home → Go online**. GPS is required — the phone is parked 400 m away by the demo GPS.
4. **Send a delivery to Ravi** → the offer appears on the phone with a countdown → **Accept delivery**.
5. Phone: open the job → **I’m heading to pickup**. Demo page: **200 m away (blocked)** — the phone says *“You are 200 m from the pickup point. Move within 50 m”* and **Confirm pickup** stays locked.
6. **Mark order prepared** (workspace), then **30 m away (allowed)** → **Confirm pickup** unlocks → tap it.
7. **Start trip to customer** → **Drive to the customer (30 s)** — watch the distance count down.
8. **Complete delivery**: type the customer's code shown on the demo page, “use a sample photo” (or the camera), cash collected → **Mark as delivered**. The walkthrough is all ticked.
9. Optional — **recall**: send another delivery, pick it up, then **Recall delivery** with a reason. The phone shows *Delivery cancelled by the workspace*; **I’ve returned the order** only works back within 50 m (**Drive to the workspace**). Then **Reassign** or **Cancel order** — the customer sees your reason.

**Reset demo** between runs.

![Pickup blocked outside 50 m](docs/screenshots/demo/02-pickup-blocked-outside-50m.png)
![Complete with code and photo](docs/screenshots/demo/03-complete-with-code-and-photo.png)
![Delivered](docs/screenshots/demo/04-delivered-walkthrough-done.png)
![Recall: returned, reassign or cancel](docs/screenshots/demo/05-recall-returned-reassign-or-cancel.png)

## Testing the 50 m area for real

Set the workspace location to where you are standing (“Use my current location”, then **Save**), open the Run app on your phone, tap **Demo GPS → Use real GPS**, and walk away from and back to the spot: **Confirm pickup** unlocks only inside the ring. A phone needs HTTPS for GPS and the camera — serve both apps over HTTPS (for example through a tunnel, with `NEXT_PUBLIC_GRAPHQL_URL` pointing at the engine's HTTPS address) and open `/orqland-run?as=00000000-0000-4000-8000-000000000003` (Ravi) or `…0004` (Priya). The simulated GPS works without HTTPS.

## Data

`pnpm run seed:dev` creates the workspace *Sj softwares*, its owner Shaju, the customer Maria and the agents Ravi and Priya. `node scripts/db/demo-scenario.mjs` (with `DATABASE_URL` set and the engine running) fills the dashboards with sample orders, bookings, sessions and rentals for screenshots.
