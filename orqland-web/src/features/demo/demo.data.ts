// [DEMO] Demo branch only — never merged.
'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { gql } from 'graphql-request';
import { graphqlClient } from '@/lib/graphqlClient';

export interface DemoAgent {
  userId: string;
  displayName: string;
  orqUserId: string;
  agentStatus: string | null;
  connectionStatus: string | null;
  availability: string | null;
  lastLat: number | null;
  lastLng: number | null;
  lastLocationAt: string | null;
  distanceFromPickupM: number | null;
  activeTasks: number;
}
export interface DemoOrder {
  orderId: string;
  orderNumber: string;
  orderStatus: string;
  createdAt: string;
  taskId: string | null;
  taskStatus: string | null;
  taskMode: string | null;
  agentUserId: string | null;
  agentName: string | null;
  deliveryOtp: string | null;
}
export interface DemoStatus {
  enabled: boolean;
  orqspaceId: string;
  ownerUserId: string;
  customerUserId: string;
  pickupLat: number | null;
  pickupLng: number | null;
  pickupLabel: string | null;
  geofenceMeters: number;
  customerLat: number | null;
  customerLng: number | null;
  customerLabel: string | null;
  agents: DemoAgent[];
  orders: DemoOrder[];
}

const STATUS = `enabled orqspaceId ownerUserId customerUserId pickupLat pickupLng pickupLabel geofenceMeters customerLat customerLng customerLabel
  agents { userId displayName orqUserId agentStatus connectionStatus availability lastLat lastLng lastLocationAt distanceFromPickupM activeTasks }
  orders { orderId orderNumber orderStatus createdAt taskId taskStatus taskMode agentUserId agentName deliveryOtp }`;

const DEMO_STATUS = gql`query DemoStatus { demoStatus { ${STATUS} } }`;
const DEMO_PREPARE = gql`mutation DemoPrepareAgents { demoPrepareAgents { ${STATUS} } }`;
const DEMO_RESET = gql`mutation DemoReset { demoReset { ${STATUS} } }`;
const DEMO_SEND = gql`mutation DemoSendDelivery($input: DemoSendDeliveryInput!) { demoSendDelivery(input: $input) { orderId } }`;
const DEMO_CUSTOMER = gql`mutation DemoSetCustomerLocation($input: DemoLocationInput!) { demoSetCustomerLocation(input: $input) { ${STATUS} } }`;

export const DEMO_KEY = ['demo', 'status'] as const;

export const useDemoStatus = (refetchMs: number | false = 2000) =>
  useQuery({ queryKey: DEMO_KEY, queryFn: async () => (await graphqlClient.request<{ demoStatus: DemoStatus }>(DEMO_STATUS)).demoStatus, refetchInterval: refetchMs, retry: false });

/** Every demo action refreshes the status (and the rest of the dashboard) when it finishes. */
export function useDemoAction<V>(run: (v: V) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: run, onSettled: () => void qc.invalidateQueries() });
}

export const demoApi = {
  prepare: () => graphqlClient.request(DEMO_PREPARE),
  reset: () => graphqlClient.request(DEMO_RESET),
  send: (input: { agentUserId?: string; markPrepared?: boolean }) => graphqlClient.request(DEMO_SEND, { input }),
  setCustomer: (input: { lat: number; lng: number }) => graphqlClient.request(DEMO_CUSTOMER, { input }),
  /** Any existing mutation, as the current (workspace owner) user. */
  run: (document: string, variables: Record<string, unknown>) => graphqlClient.request(document, variables),
};

/** postMessage protocol between the demo page and the embedded Run app. */
export type GpsPreset = 'real' | 'pickup' | 'near' | 'outside' | 'far' | 'drive-pickup' | 'drive-customer' | 'customer';
export interface GpsCommand {
  source: 'orq-demo';
  type: 'gps';
  preset: GpsPreset;
}
export interface GpsReport {
  source: 'orq-demo-run';
  type: 'gps-state';
  mode: 'real' | 'sim';
  label: string | null;
  lat: number | null;
  lng: number | null;
  distanceToPickupM: number | null;
}
