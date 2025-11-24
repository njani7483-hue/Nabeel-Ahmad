export enum EditorTool {
  NONE = 'NONE',
  CROP = 'CROP',
  DRAW = 'DRAW',
  MAGIC_REMOVE = 'MAGIC_REMOVE',
  MAGIC_ADD = 'MAGIC_ADD',
  ENHANCE = 'ENHANCE',
}

export enum Resolution {
  RES_480P = '480p',
  RES_540P = '540p',
  RES_720P = '720p',
  RES_1080P = '1080p',
  RES_4K = '4K',
}

export interface PaymentPlan {
  id: string;
  name: string;
  price: number;
  description: string;
  resolutions: Resolution[];
}

export interface UserProfile {
  email: string;
  name: string;
}

export interface UserState {
  email: string;
  isPremium: boolean;
  hasUsedFreeTrial: boolean;
  purchasedResolutions: string[]; // List of IDs or Image hashes that are paid for
}

export const UPAISA_NUMBER = "03316991328";

export type ProcessingStatus = 'idle' | 'processing' | 'success' | 'error';