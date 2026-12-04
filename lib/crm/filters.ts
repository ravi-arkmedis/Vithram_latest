import { CrmContext, monthPeriod, scopeManager, str } from './server'
import type { Filters } from './metrics'

export function parseFilters(params: URLSearchParams, ctx: CrmContext): Filters {
  const channel = params.get('channel')
  return {
    period: monthPeriod(params.get('month')),
    salesManagerId: scopeManager(ctx, params.get('salesManagerId')),
    channel: channel === 'direct' || channel === 'distributor' ? channel : 'all',
    region: str(params.get('region')),
  }
}
