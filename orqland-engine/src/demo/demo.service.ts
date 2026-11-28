// [DEMO] Demo branch only — never merged.
// Drives the real API (over HTTP, as the seeded users with dev tokens) so the demo exercises exactly what the apps do.
// Only "reset" writes to the database directly, to clear whatever a previous demo run left behind.
import { BadRequestException, ForbiddenException, Inject, Injectable, Logger } from '@nestjs/common';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import type { AuthUser } from '@/core/decorators/current-user.decorator';
import { deliveryConfig } from '@/config/delivery.config';
import { assertWorkspaceAccess } from '@/core/utils/workspace-access';
import { DRIZZLE, type DrizzleDB } from '@/infrastructure/database/drizzle.module';
import {
  ACTIVE_DELIVERY_TASK_STATUSES,
  deliveryAgentProfiles,
  deliveryOffers,
  deliveryTasks,
  orders,
  orqspaceAgentConnections,
  orqspaceDeliverySettings,
  orqUserAddresses,
  orqUsers,
} from '@/infrastructure/database/schema';
import { haversineKm } from '@/modules/maps/geo';
import { DEMO, demoEnabled } from './demo.constants';
import type { DemoLocationInput, DemoOrderType, DemoSendDeliveryInput, DemoStatusType } from './demo.types';

const ACTIVE_ORDER_STATUSES = ['PLACED', 'ACCEPTED', 'PREPARING', 'READY_FOR_FULFILMENT', 'AWAITING_CUSTOMER_PICKUP', 'OUT_FOR_DELIVERY', 'DELIVERY_FAILED', 'DELIVERY_RECALLED'] as const;
const TINY_JPEG = Buffer.from('ffd8ffe000104a46494600010100000100010000ffd9', 'hex');
const num = (v: string | null | undefined) => (v === null || v === undefined ? undefined : Number(v));

@Injectable()
export class DemoService {
  private readonly logger = new Logger('DemoService');
  private readonly api = `http://127.0.0.1:${process.env.PORT ?? 4000}`;

  constructor(@Inject(DRIZZLE) private readonly db: DrizzleDB) {}

  async assertDemo(user: AuthUser) {
    if (!demoEnabled()) throw new ForbiddenException('The demo is off. Set DEMO_MODE=true in the engine .env.');
    if (!(await assertWorkspaceAccess(DEMO.orqspaceId, user.id, this.db))) throw new ForbiddenException('Switch to the workspace owner to run the demo.');
  }

  /** The status (pickup point, drop-off, agents) is also readable by the demo agents, for the Run app's GPS simulator. */
  assertDemoViewer(user: AuthUser) {
    if (!demoEnabled()) throw new ForbiddenException('The demo is off. Set DEMO_MODE=true in the engine .env.');
    if (user.id !== DEMO.ownerId && !DEMO.agents.some((a) => a.userId === user.id)) throw new ForbiddenException('Only the demo workspace owner and demo agents can see the demo');
  }

  async status(): Promise<DemoStatusType> {
    const [settings] = await this.db.select().from(orqspaceDeliverySettings).where(eq(orqspaceDeliverySettings.orqspaceId, DEMO.orqspaceId));
    const [address] = await this.db.select().from(orqUserAddresses).where(eq(orqUserAddresses.id, DEMO.customerAddressId));
    const pickup = settings?.pickupLat ? { lat: Number(settings.pickupLat), lng: Number(settings.pickupLng) } : null;

    const agentIds = DEMO.agents.map((a) => a.userId);
    const users = await this.db.select().from(orqUsers).where(inArray(orqUsers.id, agentIds));
    const profiles = await this.db.select().from(deliveryAgentProfiles).where(inArray(deliveryAgentProfiles.userId, agentIds));
    const connections = await this.db
      .select()
      .from(orqspaceAgentConnections)
      .where(and(eq(orqspaceAgentConnections.orqspaceId, DEMO.orqspaceId), inArray(orqspaceAgentConnections.agentUserId, agentIds)))
      .orderBy(desc(orqspaceAgentConnections.createdAt));
    const loads = await this.db
      .select({ agentUserId: deliveryTasks.agentUserId, n: sql<number>`count(*)::int` })
      .from(deliveryTasks)
      .where(and(inArray(deliveryTasks.agentUserId, agentIds), inArray(deliveryTasks.status, ['ACCEPTED', 'ARRIVING_AT_PICKUP', 'PICKED_UP', 'IN_TRANSIT', 'RECALLED'])))
      .groupBy(deliveryTasks.agentUserId);

    const agents = DEMO.agents.map((a) => {
      const u = users.find((x) => x.id === a.userId);
      const p = profiles.find((x) => x.userId === a.userId);
      const c = connections.find((x) => x.agentUserId === a.userId);
      const here = p?.lastLat ? { lat: Number(p.lastLat), lng: Number(p.lastLng) } : null;
      return {
        userId: a.userId,
        displayName: u?.displayName ?? a.orqUserId,
        orqUserId: a.orqUserId,
        agentStatus: p?.agentStatus,
        connectionStatus: c?.status,
        availability: p?.availability,
        lastLat: here?.lat,
        lastLng: here?.lng,
        lastLocationAt: p?.lastLocationAt ?? undefined,
        distanceFromPickupM: here && pickup ? Math.round(haversineKm(here, pickup) * 1000) : undefined,
        activeTasks: loads.find((l) => l.agentUserId === a.userId)?.n ?? 0,
      };
    });

    return {
      enabled: demoEnabled(),
      orqspaceId: DEMO.orqspaceId,
      ownerUserId: DEMO.ownerId,
      customerUserId: DEMO.customerId,
      pickupLat: pickup?.lat,
      pickupLng: pickup?.lng,
      pickupLabel: settings?.pickupAddress ? [settings.pickupAddress.doorNo, settings.pickupAddress.street, settings.pickupAddress.city].filter(Boolean).join(', ') : undefined,
      geofenceMeters: deliveryConfig.pickupGeofenceMeters,
      customerLat: num(address?.latitude),
      customerLng: num(address?.longitude),
      customerLabel: address ? [address.doorNo, address.street, address.city].filter(Boolean).join(', ') : undefined,
      agents,
      orders: await this.recentOrders(),
    };
  }

  /** Registers both demo agents (mock KYC), connects them to the workspace and makes sure a pickup point exists. */
  async prepareAgents(): Promise<DemoStatusType> {
    const [settings] = await this.db.select().from(orqspaceDeliverySettings).where(eq(orqspaceDeliverySettings.orqspaceId, DEMO.orqspaceId));
    await this.gql(DEMO.ownerId, `mutation($i: UpdateDeliverySettingsInput!) { updateOrqspaceDeliverySettings(input: $i) { orqspaceId } }`, {
      i: {
        orqspaceId: DEMO.orqspaceId,
        ...(settings?.pickupLat ? {} : { pickupLat: DEMO.defaultPickup.lat, pickupLng: DEMO.defaultPickup.lng, pickupAddress: { doorNo: '2nd Floor', street: 'City Center Building, MG Road', city: 'Chennai', pincode: '600002' } }),
        // Long enough to explain the offer screen before it expires.
        offerTimeoutSeconds: 300,
        maxPickupRadiusKm: 50,
      },
    });

    for (const a of DEMO.agents) {
      const [profile] = await this.db.select().from(deliveryAgentProfiles).where(eq(deliveryAgentProfiles.userId, a.userId));
      if (!profile) {
        const front = await this.upload(a.userId, 'LICENCE_FRONT');
        const back = await this.upload(a.userId, 'LICENCE_BACK');
        await this.gql(a.userId, `mutation($i: RegisterDeliveryAgentInput!) { registerAsDeliveryAgent(input: $i) { agentStatus } }`, {
          i: { licenceFrontFileId: front, licenceBackFileId: back, licenceNumber: a.licence, dateOfBirth: '1995-04-12', vehicleNumber: a.vehicle, vehicleCategory: a.category, consent: true },
        });
      }
      const [connection] = await this.db
        .select()
        .from(orqspaceAgentConnections)
        .where(and(eq(orqspaceAgentConnections.orqspaceId, DEMO.orqspaceId), eq(orqspaceAgentConnections.agentUserId, a.userId), inArray(orqspaceAgentConnections.status, ['ACTIVE', 'PENDING'])))
        .limit(1);
      let connectionId = connection?.id;
      if (!connection) {
        const invited = await this.gql<{ inviteDeliveryAgent: { id: string } }>(DEMO.ownerId, `mutation($i: InviteDeliveryAgentInput!) { inviteDeliveryAgent(input: $i) { id } }`, {
          i: { orqspaceId: DEMO.orqspaceId, orqUserId: a.orqUserId, ratePerKm: DEMO.ratePerKm },
        });
        connectionId = invited.inviteDeliveryAgent.id;
      }
      if (!connection || connection.status === 'PENDING') {
        await this.gql(a.userId, `mutation($i: RespondToInvitationInput!) { respondToDeliveryInvitation(input: $i) { status } }`, { i: { connectionId, accept: true } });
      }
    }
    return this.status();
  }

  /**
   * The customer places a cash-on-delivery order, the workspace accepts it and starts preparation, and the delivery is
   * offered to the chosen agent (or assigned automatically). The agent then takes it from the Run app.
   */
  async sendDelivery(input: DemoSendDeliveryInput): Promise<DemoOrderType> {
    if (input.agentUserId && !DEMO.agents.some((a) => a.userId === input.agentUserId)) throw new BadRequestException('Pick one of the demo agents');
    const placed = await this.gql<{ placeOrder: { orders: { id: string }[] } }>(DEMO.customerId, `mutation($i: PlaceOrderInput!) { placeOrder(input: $i) { orders { id } } }`, {
      i: {
        idempotencyKey: `demo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
        items: [{ listingId: DEMO.listingId, variantId: DEMO.variantId, quantity: 1 }],
        paymentMethod: 'COD',
        requestedFulfilment: 'DELIVERY',
        addressId: DEMO.customerAddressId,
        customerNote: 'Demo order — please ring the bell',
      },
    });
    const orderId = placed.placeOrder.orders[0].id;
    await this.gql(DEMO.ownerId, `mutation($i: AcceptOrderInput!) { acceptOrder(input: $i) { id } }`, { i: { orderId, startPreparation: true, preparationMinutes: 10 } });
    await this.gql(DEMO.ownerId, `mutation($i: DispatchOrderInput!) { dispatchOrder(input: $i) { id } }`, {
      i: input.agentUserId ? { orderId, mode: 'AGENT', assignmentType: 'MANUAL', agentUserId: input.agentUserId } : { orderId, mode: 'AGENT', assignmentType: 'AUTO' },
    });
    if (input.markPrepared) await this.gql(DEMO.ownerId, `mutation($i: OrderActionInput!) { markOrderReady(input: $i) { id } }`, { i: { orderId } });
    const [order] = (await this.recentOrders()).filter((o) => o.orderId === orderId);
    return order;
  }

  /** Moves the customer's delivery address (the drop-off) — e.g. to put it a few hundred metres from the presenter. */
  async setCustomerLocation(input: DemoLocationInput): Promise<DemoStatusType> {
    await this.db
      .update(orqUserAddresses)
      .set({ latitude: input.lat.toFixed(6), longitude: input.lng.toFixed(6) })
      .where(eq(orqUserAddresses.id, DEMO.customerAddressId));
    return this.status();
  }

  /** Cancels every unfinished delivery and order of the demo workspace so a new run starts clean. */
  async reset(): Promise<DemoStatusType> {
    await this.db.transaction(async (tx) => {
      const tasks = await tx
        .select({ id: deliveryTasks.id })
        .from(deliveryTasks)
        .where(and(eq(deliveryTasks.orqspaceId, DEMO.orqspaceId), inArray(deliveryTasks.status, [...ACTIVE_DELIVERY_TASK_STATUSES])));
      const ids = tasks.map((t) => t.id);
      if (ids.length) {
        await tx.update(deliveryOffers).set({ status: 'WITHDRAWN', respondedAt: new Date() }).where(and(inArray(deliveryOffers.taskId, ids), eq(deliveryOffers.status, 'OFFERED')));
        await tx
          .update(deliveryTasks)
          .set({ status: 'CANCELLED', cancelledAt: new Date(), cancellationReason: 'Demo reset', needsAttention: false })
          .where(inArray(deliveryTasks.id, ids));
      }
      await tx
        .update(orders)
        .set({ orderStatus: 'CANCELLED', cancelledAt: new Date(), cancellationReason: 'Demo reset', cancelledByRole: 'WORKSPACE' })
        .where(and(eq(orders.orqspaceId, DEMO.orqspaceId), inArray(orders.orderStatus, [...ACTIVE_ORDER_STATUSES])));
      // With their deliveries cancelled, busy demo agents are simply online again.
      await tx
        .update(deliveryAgentProfiles)
        .set({ availability: 'ONLINE' })
        .where(and(inArray(deliveryAgentProfiles.userId, DEMO.agents.map((a) => a.userId)), eq(deliveryAgentProfiles.availability, 'BUSY')));
    });
    this.logger.log('Demo workspace reset');
    return this.status();
  }

  private async recentOrders(): Promise<DemoOrderType[]> {
    const rows = await this.db
      .select({ order: orders, task: deliveryTasks, agentName: orqUsers.displayName })
      .from(orders)
      .leftJoin(deliveryTasks, eq(deliveryTasks.orderId, orders.id))
      .leftJoin(orqUsers, eq(orqUsers.id, deliveryTasks.agentUserId))
      .where(and(eq(orders.orqspaceId, DEMO.orqspaceId), eq(orders.customerId, DEMO.customerId)))
      .orderBy(sql`(${orders.orderStatus} in ('DELIVERED','PICKED_UP','CANCELLED','REJECTED','RETURNED')) asc`, desc(orders.createdAt), desc(deliveryTasks.createdAt))
      .limit(20);
    // Newest task first per order (a reassigned order has several).
    const seen = new Set<string>();
    const out: DemoOrderType[] = [];
    for (const r of rows) {
      if (seen.has(r.order.id) || out.length >= 5) continue;
      seen.add(r.order.id);
      out.push({
        orderId: r.order.id,
        orderNumber: r.order.orderNumber,
        orderStatus: r.order.orderStatus,
        createdAt: r.order.createdAt,
        taskId: r.task?.id,
        taskStatus: r.task?.status,
        taskMode: r.task?.mode,
        agentUserId: r.task?.agentUserId ?? undefined,
        agentName: r.agentName ?? undefined,
      });
    }
    // An offered delivery has no agent yet: name the agent it is offered to.
    for (const o of out.filter((x) => x.taskStatus === 'OFFERED' && !x.agentUserId && x.taskId)) {
      const [offer] = await this.db
        .select({ agentUserId: deliveryOffers.agentUserId, name: orqUsers.displayName })
        .from(deliveryOffers)
        .innerJoin(orqUsers, eq(orqUsers.id, deliveryOffers.agentUserId))
        .where(and(eq(deliveryOffers.taskId, o.taskId!), eq(deliveryOffers.status, 'OFFERED')))
        .limit(1);
      if (offer) Object.assign(o, { agentUserId: offer.agentUserId, agentName: `${offer.name} (offered)` });
    }
    // The customer's delivery code, exactly as the customer app shows it.
    for (const o of out) {
      if (!o.taskId || ['DELIVERED', 'CANCELLED'].includes(o.orderStatus)) continue;
      const res = await this.gql<{ myOrder: { deliveryOtp: string | null } }>(DEMO.customerId, `query($id: ID!) { myOrder(orderId: $id) { deliveryOtp } }`, { id: o.orderId }).catch(() => null);
      o.deliveryOtp = res?.myOrder.deliveryOtp ?? undefined;
    }
    return out;
  }

  private async gql<T = unknown>(userId: string, query: string, variables: Record<string, unknown>): Promise<T> {
    const res = await fetch(`${this.api}/graphql`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer dev:${userId}` },
      body: JSON.stringify({ query, variables }),
    });
    const body = (await res.json()) as { data?: T; errors?: { message: string }[] };
    if (body.errors?.length) throw new BadRequestException(body.errors.map((e) => e.message).join('; '));
    return body.data as T;
  }

  private async upload(userId: string, purpose: string): Promise<string> {
    const form = new FormData();
    form.append('file', new Blob([TINY_JPEG], { type: 'image/jpeg' }), 'licence.jpg');
    const res = await fetch(`${this.api}/delivery/files?purpose=${purpose}`, { method: 'POST', headers: { authorization: `Bearer dev:${userId}` }, body: form });
    const body = (await res.json()) as { id?: string; message?: string };
    if (!res.ok || !body.id) throw new BadRequestException(`Licence photo upload failed: ${body.message ?? res.status}`);
    return body.id;
  }
}
