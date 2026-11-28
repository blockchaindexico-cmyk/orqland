// [DEMO] Demo branch only — never merged.
import { UseGuards } from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { CurrentUser, type AuthUser } from '@/core/decorators/current-user.decorator';
import { GqlAuthGuard } from '@/core/guards/gql-auth.guard';
import { DEMO } from './demo.constants';
import { DemoService } from './demo.service';
import { DemoLocationInput, DemoOrderType, DemoSendDeliveryInput, DemoStatusType } from './demo.types';

@Resolver()
@UseGuards(GqlAuthGuard)
export class DemoResolver {
  constructor(private readonly demo: DemoService) {}

  @Query(() => DemoStatusType)
  async demoStatus(@CurrentUser() user: AuthUser) {
    if (user.id === DEMO.ownerId) {
      await this.demo.assertDemo(user);
      return this.demo.status();
    }
    this.demo.assertDemoViewer(user);
    // Agents get the map points only — never the customer's delivery code.
    return { ...(await this.demo.status()), orders: [] };
  }

  @Mutation(() => DemoStatusType)
  async demoPrepareAgents(@CurrentUser() user: AuthUser) {
    await this.demo.assertDemo(user);
    return this.demo.prepareAgents();
  }

  @Mutation(() => DemoOrderType)
  async demoSendDelivery(@CurrentUser() user: AuthUser, @Args('input') input: DemoSendDeliveryInput) {
    await this.demo.assertDemo(user);
    return this.demo.sendDelivery(input);
  }

  @Mutation(() => DemoStatusType)
  async demoSetCustomerLocation(@CurrentUser() user: AuthUser, @Args('input') input: DemoLocationInput) {
    await this.demo.assertDemo(user);
    return this.demo.setCustomerLocation(input);
  }

  @Mutation(() => DemoStatusType)
  async demoReset(@CurrentUser() user: AuthUser) {
    await this.demo.assertDemo(user);
    return this.demo.reset();
  }
}
