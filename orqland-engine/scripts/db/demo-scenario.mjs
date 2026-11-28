// Dev-only: fills the running harness with realistic orders, bookings, sessions and rentals for screenshots / demos.
import pg from 'pg';

const API = process.env.API ?? 'http://localhost:4000';
const U = {
  owner: '00000000-0000-4000-8000-000000000001',
  customer: '00000000-0000-4000-8000-000000000002',
  ravi: '00000000-0000-4000-8000-000000000003',
  priya: '00000000-0000-4000-8000-000000000004',
};
const WS = '00000000-0000-4000-8000-0000000000a1';
const L = { simple: '00000000-0000-4000-8000-0000000000c2', coffee: '00000000-0000-4000-8000-0000000000c1', small: '00000000-0000-4000-8000-0000000000d1', service: '00000000-0000-4000-8000-0000000000c3', hair: '00000000-0000-4000-8000-0000000000c4', dinner: '00000000-0000-4000-8000-0000000000c5', consult: '00000000-0000-4000-8000-0000000000c6', workshop: '00000000-0000-4000-8000-0000000000c7', yoga: '00000000-0000-4000-8000-0000000000c8', camera: '00000000-0000-4000-8000-0000000000c9' };
const ADDRESS = '00000000-0000-4000-8000-0000000000b1';
const PICKUP = { lat: 13.0827, lng: 80.2707 };
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
const sql = (q, p = []) => db.query(q, p);

async function gql(user, query, variables = {}) {
  const r = await fetch(`${API}/graphql`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer dev:${user}` }, body: JSON.stringify({ query, variables }) });
  const b = await r.json();
  if (b.errors) throw new Error(`${query.slice(0, 60)}: ${b.errors.map((e) => e.message).join('; ')}`);
  return b.data;
}
const act = async (user, name, type, input, fields = 'id') => (await gql(user, `mutation($i: ${type}!) { ${name}(input: $i) { ${fields} } }`, { i: input }))[name];
const soft = async (fn) => {
  try {
    return await fn();
  } catch (e) {
    console.log('  (skipped)', e.message.slice(0, 140));
    return null;
  }
};
const jpeg = Buffer.from('ffd8ffe000104a46494600010100000100010000ffd9', 'hex');
async function upload(user, purpose) {
  const f = new FormData();
  f.append('file', new Blob([jpeg], { type: 'image/jpeg' }), 'photo.jpg');
  const r = await fetch(`${API}/delivery/files?purpose=${purpose}`, { method: 'POST', headers: { authorization: `Bearer dev:${user}` }, body: f });
  return (await r.json()).id;
}
const key = (p) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const hours = (h, min = 0) => {
  const d = new Date(Date.now() + h * 3_600_000);
  d.setMinutes(min, 0, 0);
  return d.toISOString();
};
const online = (user, lat = PICKUP.lat, lng = PICKUP.lng) => gql(user, `mutation($l: AvailabilityLocationInput!) { setMyAvailability(availability: ONLINE, location: $l) { availability } }`, { l: { lat, lng, accuracyM: 8, recordedAt: new Date().toISOString() } });

console.log('Workspace pickup point, agents and connections');
await act(U.owner, 'updateOrqspaceDeliverySettings', 'UpdateDeliverySettingsInput', { orqspaceId: WS, pickupLat: PICKUP.lat, pickupLng: PICKUP.lng, pickupAddress: { doorNo: '2nd Floor', street: 'City Center Building, MG Road', city: 'Chennai', pincode: '600002' } }, 'readyForAgentDispatch');
for (const [user, licence, vehicle, cat] of [
  [U.ravi, 'TN0920150001234', 'TN09AB1234', 'MOTORCYCLE'],
  [U.priya, 'TN1020180004321', 'TN10CD5678', 'SCOOTER'],
]) {
  await soft(async () => {
    const files = { licenceFrontFileId: await upload(user, 'LICENCE_FRONT'), licenceBackFileId: await upload(user, 'LICENCE_BACK') };
    await act(user, 'registerAsDeliveryAgent', 'RegisterDeliveryAgentInput', { ...files, licenceNumber: licence, dateOfBirth: '1995-04-12', vehicleNumber: vehicle, vehicleCategory: cat, consent: true }, 'agentStatus');
  });
  const orqId = user === U.ravi ? 'ORQRAVI00003' : 'ORQPRIYA0004';
  const invite = await soft(() => act(U.owner, 'inviteDeliveryAgent', 'InviteDeliveryAgentInput', { orqspaceId: WS, orqUserId: orqId, ratePerKm: '12' }));
  if (invite) await soft(() => act(user, 'respondToDeliveryInvitation', 'RespondToInvitationInput', { connectionId: invite.id, accept: true }, 'status'));
  await soft(() => online(user));
}
await soft(() => act(U.owner, 'setProductPreparationTime', 'SetPreparationTimeInput', { orqspaceId: WS, listingId: L.simple, preparationMinutes: 20 }, 'listingId'));

const place = async (extra = {}, item = { listingId: L.simple, quantity: 1 }) =>
  (await act(U.customer, 'placeOrder', 'PlaceOrderInput', { idempotencyKey: key('demo'), items: [item], paymentMethod: 'COD', requestedFulfilment: 'DELIVERY', addressId: ADDRESS, ...extra }, 'orders { id orderNumber }')).orders[0];
const accept = (id, prep = true, minutes) => act(U.owner, 'acceptOrder', 'AcceptOrderInput', { orderId: id, startPreparation: prep, preparationMinutes: minutes }, 'orderStatus');

console.log('Product orders');
const newOrder = await place();
const scheduled = await place({ scheduledFor: hours(5, 30) });
await place({ scheduledFor: hours(26), requestedFulfilment: 'PICKUP', addressId: undefined });
const acceptedDue = await place();
await accept(acceptedDue.id, false);
const delayed = await place({}, { listingId: L.coffee, variantId: L.small, quantity: 2 });
await accept(delayed.id, true, 15);
await sql(`update orders set preparing_at = now() - interval '40 minutes', preparation_due_at = now() - interval '25 minutes', expected_completion_at = now() - interval '9 minutes' where id = $1`, [delayed.id]);
const preparing = await place();
await accept(preparing.id, true);
// Agent Ravi: out for delivery (live map, Track, Cancel delivery)
const live = await place();
await accept(live.id, true, 10);
const t1 = await act(U.owner, 'dispatchOrder', 'DispatchOrderInput', { orderId: live.id, mode: 'AGENT', assignmentType: 'MANUAL', agentUserId: U.ravi }, 'id currentOffer { id }');
await act(U.ravi, 'acceptDeliveryOffer', 'OfferResponseInput', { offerId: t1.currentOffer.id }, 'status');
await act(U.owner, 'markOrderReady', 'OrderActionInput', { orderId: live.id }, 'orderStatus');
await act(U.ravi, 'confirmDeliveryPickup', 'TaskActionInput', { taskId: t1.id, lat: 13.0828, lng: 80.2708, accuracyM: 10 }, 'status');
await act(U.ravi, 'startDeliveryTransit', 'TaskActionInput', { taskId: t1.id }, 'status');
for (const [i, [lat, lng]] of [[13.0790, 80.2650], [13.0700, 80.2560], [13.0600, 80.2470], [13.0520, 80.2400]].entries()) {
  await sql(`update delivery_agent_profiles set last_location_at = now() - interval '1 minute' where user_id = $1`, [U.ravi]);
  await soft(() => gql(U.ravi, `mutation($i: LocationPingInput!) { recordMyLocation(input: $i) { accepted } }`, { i: { lat, lng, accuracyM: 9, recordedAt: new Date(Date.now() - (4 - i) * 1000).toISOString() } }));
}
// Agent Priya: delivery recalled by the workspace (agent bringing it back)
const recalled = await place();
await accept(recalled.id, true, 10);
const t2 = await act(U.owner, 'dispatchOrder', 'DispatchOrderInput', { orderId: recalled.id, mode: 'AGENT', assignmentType: 'MANUAL', agentUserId: U.priya }, 'id currentOffer { id }');
await act(U.priya, 'acceptDeliveryOffer', 'OfferResponseInput', { offerId: t2.currentOffer.id }, 'status');
await act(U.owner, 'markOrderReady', 'OrderActionInput', { orderId: recalled.id }, 'orderStatus');
await act(U.priya, 'confirmDeliveryPickup', 'TaskActionInput', { taskId: t2.id, lat: 13.0828, lng: 80.2708, accuracyM: 10 }, 'status');
await act(U.owner, 'recallDelivery', 'TaskReasonInput', { taskId: t2.id, reason: 'Customer asked us to hold the order until tomorrow' }, 'status');
// Own staff
const own = await place();
await accept(own.id, true, 10);
await act(U.owner, 'dispatchOrder', 'DispatchOrderInput', { orderId: own.id, mode: 'SELF', selfStaffName: 'Arun (store)', selfStaffPhone: '+919800000099' });
// Pickup: ready, customer arrived
const pickup = await place({ requestedFulfilment: 'PICKUP', addressId: undefined });
await accept(pickup.id, true, 5);
await act(U.owner, 'markOrderReady', 'OrderActionInput', { orderId: pickup.id }, 'orderStatus');
await act(U.owner, 'markOrderAwaitingPickup', 'OrderActionInput', { orderId: pickup.id }, 'orderStatus');
await act(U.customer, 'markArrivedForPickup', 'OrderActionInput', { orderId: pickup.id }, 'id');

console.log('Services, slots and bookings');
for (const [listingId, serviceType, extra] of [
  [L.hair, 'AT_PROVIDER_LOCATION', { durationMinutes: 60 }],
  [L.service, 'AT_CUSTOMER_LOCATION', { durationMinutes: 30, allowSlotBooking: false }],
  [L.dinner, 'DINE_IN', { durationMinutes: 90, maxGuests: 6 }],
  [L.consult, 'CONSULTING', { durationMinutes: 30, priceUnit: 'PER_BOOKING' }],
  [L.workshop, 'WORKSHOP', {}],
  [L.yoga, 'ONLINE', {}],
]) await act(U.owner, 'upsertServiceOffering', 'UpsertServiceOfferingInput', { listingId, serviceType, isActive: true, ...extra }, 'listingId');
const slots = await act(U.owner, 'createServiceSlots', 'CreateServiceSlotsInput', { listingId: L.hair, startTimes: [hours(2), hours(3), hours(26), hours(27)], capacity: 1 }, 'id startsAt');
const book = (input) => act(U.customer, 'bookService', 'BookServiceInput', { idempotencyKey: key('bkg'), paymentMethod: 'COD', guests: 1, ...input }, 'id');
await book({ listingId: L.service, requestedStart: hours(30, 0), requestedEnd: hours(35, 0), addressId: ADDRESS, note: 'Laptop fan is noisy' });
const proposed = await book({ listingId: L.consult, requestedStart: hours(40) });
await act(U.customer, 'proposeMyBookingTime', 'ProposeBookingTimeInput', { bookingId: proposed.id, start: hours(43) }, 'id');
const inProgress = await book({ listingId: L.hair, slotId: slots[0].id });
await act(U.owner, 'acceptBooking', 'BookingActionInput', { bookingId: inProgress.id });
await act(U.owner, 'startBookingPreparation', 'StartBookingPreparationInput', { bookingId: inProgress.id });
await act(U.owner, 'markBookingReady', 'BookingActionInput', { bookingId: inProgress.id });
await act(U.owner, 'startBookingService', 'BookingActionInput', { bookingId: inProgress.id });
await sql(`update service_bookings set service_started_at = now() - interval '40 minutes' where id = $1`, [inProgress.id]);
const ready = await book({ listingId: L.service, requestedStart: hours(6), addressId: ADDRESS });
await act(U.owner, 'acceptBooking', 'BookingActionInput', { bookingId: ready.id });
await act(U.owner, 'startBookingPreparation', 'StartBookingPreparationInput', { bookingId: ready.id });
const done = await book({ listingId: L.hair, slotId: slots[1].id });
for (const m of ['acceptBooking', 'startBookingPreparation', 'markBookingReady', 'startBookingService']) await act(U.owner, m, m === 'startBookingPreparation' ? 'StartBookingPreparationInput' : 'BookingActionInput', { bookingId: done.id });
await act(U.owner, 'completeBookingService', 'CompleteBookingInput', { bookingId: done.id, paymentCollected: true });
await sql(`update service_bookings set completed_at = now() - interval '12 hours' where id = $1`, [done.id]);
const upcoming = await book({ listingId: L.hair, slotId: slots[2].id });
await act(U.owner, 'acceptBooking', 'BookingActionInput', { bookingId: upcoming.id });

console.log('Sessions');
const ws = await act(U.owner, 'createServiceSession', 'CreateServiceSessionInput', { listingId: L.workshop, startsAt: hours(50), endsAt: hours(52), capacity: 12 });
await act(U.owner, 'publishServiceSession', 'SessionActionInput', { sessionId: ws.id });
await act(U.customer, 'bookSessionSeat', 'BookSessionInput', { idempotencyKey: key('seat'), sessionId: ws.id, guests: 2, paymentMethod: 'ONLINE' });
const yoga = await act(U.owner, 'createServiceSession', 'CreateServiceSessionInput', { listingId: L.yoga, startsAt: hours(1, 40), endsAt: hours(2, 40), capacity: 30 });
await act(U.owner, 'publishServiceSession', 'SessionActionInput', { sessionId: yoga.id });
await act(U.customer, 'bookSessionSeat', 'BookSessionInput', { idempotencyKey: key('seat'), sessionId: yoga.id, guests: 1, paymentMethod: 'COD' });

console.log('Rentals');
await act(U.owner, 'upsertRentalOffering', 'UpsertRentalOfferingInput', { listingId: L.camera, rateUnit: 'DAY', depositAmount: '5000', lateFeePerUnit: '500', isActive: true }, 'listingId');
const rent = (extra) => act(U.customer, 'requestRental', 'RequestRentalInput', { idempotencyKey: key('rnt'), listingId: L.camera, mode: 'SCHEDULED', startAt: hours(48), endAt: hours(48 + 72), handoverMethod: 'CUSTOMER_PICKUP', returnMethod: 'CUSTOMER_RETURN', paymentMethod: 'COD', ...extra });
await rent({ note: 'For a wedding shoot' });
const overdue = await rent({ startAt: hours(1), endAt: hours(25) });
await act(U.owner, 'acceptRental', 'RentalActionInput', { rentalId: overdue.id });
await act(U.owner, 'confirmRentalHandover', 'RentalActionInput', { rentalId: overdue.id });
await sql(`update rental_bookings set start_at = now() - interval '3 days', end_at = now() - interval '5 hours 20 minutes' where id = $1`, [overdue.id]);
const extending = await rent({ startAt: hours(200), endAt: hours(248), handoverMethod: 'SELLER_DELIVERY', returnMethod: 'SELLER_PICKUP', addressId: ADDRESS });
await act(U.owner, 'acceptRental', 'RentalActionInput', { rentalId: extending.id });
await act(U.customer, 'requestRentalExtension', 'RequestRentalExtensionInput', { rentalId: extending.id, newEndAt: hours(296), note: 'Shoot extended by two days' });
console.log('Done', { newOrder: newOrder.orderNumber, scheduled: scheduled.orderNumber, live: live.id, recalled: recalled.id });
await db.end();
