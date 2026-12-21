import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import {
  resolveTrackerIp,
  type TrackerRequest,
} from '../security/http-security';

/**
 * Rate-limits per real client IP even though browser traffic arrives through
 * the frontend server (one shared egress IP). The forwarded `x-client-ip`
 * header is trusted only when `x-proxy-secret` matches the
 * `PROXY_SHARED_SECRET` env value; see `resolveTrackerIp`. `trust proxy`
 * stays off, so direct callers cannot spoof `x-forwarded-for` either.
 */
@Injectable()
export class ProxyAwareThrottlerGuard extends ThrottlerGuard {
  protected override async getTracker(
    req: Record<string, unknown>,
  ): Promise<string> {
    return resolveTrackerIp(req as TrackerRequest);
  }
}
