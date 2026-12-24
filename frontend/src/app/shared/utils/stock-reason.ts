const KNOWN_REASON_LABELS: Record<string, string> = {
  INITIAL_STOCK: 'Initial stock',
  RESTOCK: 'Restock',
  ADJUSTMENT: 'Manual adjustment',
  SALE: 'Sale',
  DAMAGED: 'Damaged',
  AUDIT: 'Stock audit',
  ORDER_FULFILLMENT: 'Order fulfillment',
};

/**
 * Maps known system reason codes to plain-language labels while preserving
 * custom reasons exactly as typed by the user.
 */
export function formatMovementReason(reason: string): string {
  const trimmed = reason.trim();
  if (!trimmed) {
    return 'Adjustment';
  }
  const upper = trimmed.toUpperCase();
  if (KNOWN_REASON_LABELS[upper]) {
    return KNOWN_REASON_LABELS[upper];
  }
  if (upper.startsWith('ORDER_')) {
    const suffix = trimmed.slice(6).replace(/_/g, ' ');
    return suffix ? `Order ${suffix}` : 'Order fulfillment';
  }
  return reason;
}
