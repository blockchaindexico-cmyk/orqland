// [DEMO] Demo branch only — never merged. Seeded people and places the demo drives (see scripts/db/seed-dev.ts).

export const DEMO = {
  orqspaceId: '00000000-0000-4000-8000-0000000000a1',
  ownerId: '00000000-0000-4000-8000-000000000001',
  customerId: '00000000-0000-4000-8000-000000000002',
  customerAddressId: '00000000-0000-4000-8000-0000000000b1',
  /** 1 kg Filter Coffee Pack — unlimited stock, so demo orders never run the inventory down. */
  listingId: '00000000-0000-4000-8000-0000000000c1',
  variantId: '00000000-0000-4000-8000-0000000000d2',
  agents: [
    { userId: '00000000-0000-4000-8000-000000000003', orqUserId: 'ORQRAVI00003', licence: 'TN0920150001234', vehicle: 'TN09AB1234', category: 'MOTORCYCLE' },
    { userId: '00000000-0000-4000-8000-000000000004', orqUserId: 'ORQPRIYA0004', licence: 'TN1020180004321', vehicle: 'TN10CD5678', category: 'SCOOTER' },
  ],
  /** Default pickup point when the workspace has none yet (Chennai Central). */
  defaultPickup: { lat: 13.0827, lng: 80.2707 },
  ratePerKm: '12',
};

/** The demo endpoints only exist when DEMO_MODE=true (set in the harness .env). */
export const demoEnabled = () => process.env.DEMO_MODE === 'true';
