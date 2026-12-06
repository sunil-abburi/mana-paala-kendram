export type Language = 'te' | 'en';
export type UserRole = 'customer' | 'vendor';
export type MilkType = 'buffalo' | 'cow';

export interface RegisteredAccount {
  id: string;
  role: UserRole;
  name: string;
  phone: string;
  username: string;
  password: string; // Stored locally for offline test validation; production Supabase uses Auth
  pincode: string;
  recoveryEmail?: string;
  street?: string;
  landmark?: string;
  dpdpConsentAt: string;
}

export interface UserSession {
  id: string;
  role: UserRole;
  name: string;
  phone: string;
  username: string;
  pincode: string;
  recoveryEmail?: string;
  dpdpConsentAt: string;
}

export interface VendorProfile {
  id: string;
  ownerUserId: string;
  dairyName: string;
  dairyNameTe: string;
  ownerName: string;
  phone: string;
  upiId: string;
  fssaiNo?: string;
  pincodes: string[];
  areas: string;
  areasTe: string;
  buffaloRate: number;
  cowRate: number;
  morningWindow: string;
  cutoffHour: number; // default 21 (9:00 PM)
  verified: boolean;
}

export interface Subscription {
  id: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  vendorId: string;
  milkType: MilkType;
  dailyLitres: number;
  ratePerLitre: number;
  pincode: string;
  street: string;
  landmark: string;
  doorstepLat: number;
  doorstepLng: number;
  routeOrder: number;
  active: boolean;
}

export type OverrideType = 'pause' | 'extra';

export interface DailyOverride {
  id: string;
  subscriptionId: string;
  date: string; // YYYY-MM-DD
  type: OverrideType;
  extraLitres: number;
  createdAt: string;
  synced?: boolean;
}

export type DeliveryStatus = 'delivered' | 'skipped';

export interface DeliveryLog {
  id: string;
  subscriptionId: string;
  date: string; // YYYY-MM-DD
  deliveredLitres: number;
  status: DeliveryStatus;
  markedAt: string;
  editedAt?: string;
  synced: boolean;
}

export type PaymentStatus = 'pending' | 'confirming' | 'paid';

export interface PaymentRecord {
  id: string;
  subscriptionId: string;
  month: string; // YYYY-MM
  amount: number;
  mode: 'upi' | 'cash';
  status: PaymentStatus;
  referenceNote?: string;
  updatedAt: string;
  synced?: boolean;
}

export interface VoiceActionProposal {
  id: string;
  kind: 'pause_tomorrow' | 'extra_tomorrow' | 'mark_delivered';
  title: string;
  subtitle: string;
  subscriptionId: string;
  date: string;
  litres?: number;
}

export interface VoiceAssistantReply {
  spokenText: string;
  cardTitle: string;
  cardBody: string;
  proposal?: VoiceActionProposal;
  blockedReason?: string;
}

export interface CloudConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
}
