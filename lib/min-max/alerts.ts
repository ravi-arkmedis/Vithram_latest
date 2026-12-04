export type MinMaxAlert = 'below_min' | 'at_min' | 'below_reorder' | 'at_reorder' | 'no_alert'
export const ALERTS: {id: MinMaxAlert; label: string; color: string}[] = [
  {id:'below_min', label:'Below Min Level', color:'bg-red-100 text-red-800'},
  {id:'at_min', label:'At Min Level', color:'bg-orange-100 text-orange-800'},
  {id:'below_reorder', label:'Below Reorder Level', color:'bg-amber-100 text-amber-800'},
  {id:'at_reorder', label:'At Reorder Level', color:'bg-blue-100 text-blue-800'},
  {id:'no_alert', label:'No Alert', color:'bg-green-100 text-green-800'},
]
export function classifyMinMax(item: {available_stock?: number|null; current_stock?: number|null; reserved_stock?: number|null; min_level?: number|null; reorder_level?: number|null}): MinMaxAlert {
  const available = Number(item.available_stock ?? (Number(item.current_stock ?? 0)-Number(item.reserved_stock ?? 0)))
  const min = Number(item.min_level ?? 0)
  const reorder = Number(item.reorder_level ?? 0)
  if (available < min) return 'below_min'
  if (available === min) return 'at_min'
  if (available < reorder) return 'below_reorder'
  if (available === reorder) return 'at_reorder'
  return 'no_alert'
}
export function needsLevelWarning(item: {min_level?:number|null; reorder_level?:number|null; max_level?:number|null}): boolean {
  const min=Number(item.min_level ?? 0), reorder=Number(item.reorder_level ?? 0), max=Number(item.max_level ?? 0)
  return min<0 || reorder<min || (max>0 && max<reorder)
}
