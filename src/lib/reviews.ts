import { safeEqual, sha256 } from "./crypto";

/** Normalizes an email address for constant-time comparison and hashing. */
export const normalizeEmail = (raw: string) => raw.trim().toLowerCase();

/** Normalizes Indian mobile numbers (strips non-digits and leading +91/0) for comparison. */
export function normalizePhone(raw: string) {
  const d = raw.replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, "");
  return d.length >= 10 ? d : "";
}

/**
 * Checks whether the supplied contact string (email or phone) matches the order record
 * using constant-time equality checks to avoid timing side-channels.
 */
export function contactMatchesOrder(contact: string, order: { email: string; phone: string }) {
  const trimmed = contact.trim();
  if (!trimmed) return null;
  if (trimmed.includes("@")) {
    const got = normalizeEmail(trimmed);
    const exp = normalizeEmail(order.email);
    if (safeEqual(got, exp)) return sha256(`email:${got}`);
    return null;
  }
  const got = normalizePhone(trimmed);
  const exp = normalizePhone(order.phone);
  if (got && exp && safeEqual(got, exp)) return sha256(`phone:${got}`);
  return null;
}

/**
 * Clearly defined review eligibility policy:
 * Unpaid, cancelled, returned, failed, or fully refunded orders cannot submit verified reviews.
 */
export function isOrderEligibleForReview(order: { status: string; paymentStatus: string }) {
  if (["pending_payment", "cancelled", "returned"].includes(order.status)) return false;
  if (["failed", "refunded"].includes(order.paymentStatus)) return false;
  return true;
}

export const REVIEW_STATUS_LABEL: Record<string, string> = {
  pending: "Pending",
  approved: "Approved",
  rejected: "Rejected",
};
