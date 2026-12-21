/*
  Refunds are paid by staff from the Hubtel or Paystack dashboard. Nothing here moves money:
  it records that a refund is owed and that it was sent, so the student can see where it stands.
*/

const hasRefund = (request) => request.refundStatus === 'due' || request.refundStatus === 'refunded';

/** Why this request cannot be marked as owing a refund, or null when it can */
function refundBlocker(request) {
  if (request.paymentStatus !== 'paid') return 'No confirmed payment on this request, so there is nothing to refund';
  if (hasRefund(request)) return 'A refund is already recorded for this request';
  if (request.status === 'paid') return 'This card was used to pay the school';
  if (request.status === 'assigned') return 'Expire the card first, so it cannot be used after the refund';
  if (request.needsManualClose) return 'Close this card with the card source first, then record the refund';
  return null;
}

function markRefundDue(request, reason, now = new Date()) {
  request.refundStatus = 'due';
  request.refundReason = reason;
  request.refundDueAt = now;
  // A request that is owed a refund must never receive a card afterwards
  if (request.status === 'pending') request.status = 'declined';
}

function markRefunded(request, reference, now = new Date()) {
  request.refundStatus = 'refunded';
  request.refundReference = reference;
  request.refundedAt = now;
}

module.exports = { hasRefund, refundBlocker, markRefundDue, markRefunded };
