import { OwnedFish, RarityId } from './types';

export interface OnlinePlayerDoc {
  uid: string;
  displayName: string;
  telegramId: string;
  telegramUsername: string;
  telegramUsernameLower: string;
  hideTelegram?: boolean;
  balance: number;
  netWorth: number;
  fishCount: number;
  tankLevel: number;
  storageLevel: number;
  activeThemeId: string;
  ownedThemeIds: string[];
  ownedDecorIds: string[];
  activeDecorIds: string[];
  decorTransforms: Record<string, { x: number; z: number; rotY: number }>;
  foodInventory: Record<string, number>;
  fish: OwnedFish[];
  storedFish: OwnedFish[];
  upgrades: Record<string, number>;
  wheelWindowStartAt: number;
  wheelSpinsUsedInWindow: number;
  wheelFreeSpins?: number;
  friendUids?: string[];
  friendSlotUpgrades?: number;
  totalCasesOpened: number;
  totalFishSold: number;
  totalEggsSold: number;
  totalPearlsCollected: number;
  bestDropValue: number;
  updatedAt?: unknown;
  createdAt?: unknown;
}

export type MarketListingStatus = 'open' | 'sold' | 'cancelled';

export interface MarketListingDoc {
  id: string;
  sellerUid: string;
  sellerName: string;
  sellerUsername: string;
  sellerTelegramId: string;
  fish: OwnedFish;
  speciesId: string;
  speciesName: string;
  speciesNameLower: string;
  rarity: RarityId;
  fromCase: boolean;
  askPrice: number;
  status: MarketListingStatus;
  buyerUid: string;
  soldPrice: number;
  offerCount: number;
  createdAtMs: number;
  updatedAt?: unknown;
  createdAt?: unknown;
}

export type MarketOfferStatus = 'pending' | 'accepted' | 'rejected' | 'cancelled' | 'refunded';

export interface MarketOfferDoc {
  id: string;
  listingId: string;
  listingSpeciesName: string;
  listingRarity: RarityId;
  sellerUid: string;
  buyerUid: string;
  buyerName: string;
  buyerUsername: string;
  amount: number;
  message: string;
  status: MarketOfferStatus;
  createdAtMs: number;
  updatedAt?: unknown;
  createdAt?: unknown;
}

export type InboxEventType =
  | 'money_received'
  | 'fish_gift'
  | 'food_gift'
  | 'market_sold'
  | 'market_offer'
  | 'offer_accepted'
  | 'offer_rejected'
  | 'friend_request'
  | 'friend_accepted';

export type FriendRequestStatus = 'pending' | 'accepted' | 'rejected' | 'cancelled';

export interface FriendRequestDoc {
  id: string;
  fromUid: string;
  fromName: string;
  fromUsername: string;
  toUid: string;
  toName: string;
  toUsername: string;
  status: FriendRequestStatus;
  createdAtMs: number;
  updatedAt?: unknown;
  createdAt?: unknown;
}

export interface InboxEventDoc {
  id: string;
  type: InboxEventType;
  fromUid: string;
  fromName: string;
  fromUsername: string;
  title: string;
  detail: string;
  amount: number;
  read: boolean;
  createdAtMs: number;
  createdAt?: unknown;
}

export interface LeaderboardEntry {
  uid: string;
  displayName: string;
  telegramId: string;
  telegramUsername: string;
  hideTelegram?: boolean;
  balance: number;
  netWorth: number;
  fishCount: number;
  tankLevel: number;
  rank: number;
}
