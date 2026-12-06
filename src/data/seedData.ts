import { DeliveryLog, PaymentRecord, RegisteredAccount, Subscription, VendorProfile } from '../types';

/**
 * Clean fresh-start state: zero fabricated users, phone numbers, UPI IDs, or logs.
 * Real accounts, vendors, subscriptions, and delivery logs are created by users themselves.
 */
export const EMPTY_ACCOUNTS: RegisteredAccount[] = [];
export const EMPTY_VENDORS: VendorProfile[] = [];
export const EMPTY_SUBSCRIPTIONS: Subscription[] = [];
export const EMPTY_LOGS: DeliveryLog[] = [];
export const EMPTY_PAYMENTS: PaymentRecord[] = [];
