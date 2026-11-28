// [DEMO] Demo branch only — never merged.
import { Field, Float, ID, InputType, Int, ObjectType } from '@nestjs/graphql';
import { IsBoolean, IsLatitude, IsLongitude, IsOptional, IsUUID } from 'class-validator';

@ObjectType()
export class DemoAgentType {
  @Field(() => ID) userId: string;
  @Field() displayName: string;
  @Field() orqUserId: string;
  @Field({ nullable: true }) agentStatus?: string;
  @Field({ nullable: true }) connectionStatus?: string;
  @Field({ nullable: true }) availability?: string;
  @Field(() => Float, { nullable: true }) lastLat?: number;
  @Field(() => Float, { nullable: true }) lastLng?: number;
  @Field({ nullable: true }) lastLocationAt?: Date;
  /** Straight-line distance from the workspace pickup point, in metres. */
  @Field(() => Int, { nullable: true }) distanceFromPickupM?: number;
  @Field(() => Int) activeTasks: number;
}

@ObjectType()
export class DemoOrderType {
  @Field(() => ID) orderId: string;
  @Field() orderNumber: string;
  @Field() orderStatus: string;
  @Field() createdAt: Date;
  @Field(() => ID, { nullable: true }) taskId?: string;
  @Field({ nullable: true }) taskStatus?: string;
  @Field({ nullable: true }) taskMode?: string;
  @Field(() => ID, { nullable: true }) agentUserId?: string;
  @Field({ nullable: true }) agentName?: string;
  /** The customer's 4-digit delivery code (what the customer reads out at the door). */
  @Field({ nullable: true }) deliveryOtp?: string;
}

@ObjectType()
export class DemoStatusType {
  @Field() enabled: boolean;
  @Field(() => ID) orqspaceId: string;
  @Field(() => ID) ownerUserId: string;
  @Field(() => ID) customerUserId: string;
  @Field(() => Float, { nullable: true }) pickupLat?: number;
  @Field(() => Float, { nullable: true }) pickupLng?: number;
  @Field({ nullable: true }) pickupLabel?: string;
  @Field(() => Int) geofenceMeters: number;
  @Field(() => Float, { nullable: true }) customerLat?: number;
  @Field(() => Float, { nullable: true }) customerLng?: number;
  @Field({ nullable: true }) customerLabel?: string;
  @Field(() => [DemoAgentType]) agents: DemoAgentType[];
  /** Active demo orders first, then the most recent finished ones. */
  @Field(() => [DemoOrderType]) orders: DemoOrderType[];
}

@InputType()
export class DemoSendDeliveryInput {
  /** Offer to this agent; omit for automatic assignment. */
  @Field(() => ID, { nullable: true }) @IsOptional() @IsUUID() agentUserId?: string;
  /** Mark the order prepared right away (otherwise the workspace marks it prepared during the demo). */
  @Field({ nullable: true }) @IsOptional() @IsBoolean() markPrepared?: boolean;
}

@InputType()
export class DemoLocationInput {
  @Field(() => Float) @IsLatitude() lat: number;
  @Field(() => Float) @IsLongitude() lng: number;
}
