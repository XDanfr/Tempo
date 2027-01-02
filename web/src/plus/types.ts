import type { ComponentType } from "react";

export interface PlusFeatureItem {
  id: string;
  title: string;
  description: string;
}

export interface PlusModalProps {
  open: boolean;
  onClose: () => void;
  onNavigate?: (to: string) => void;
}

export interface ProfileThemeModalProps {
  open: boolean;
  onClose: () => void;
  previewMode?: boolean;
}

export interface PlusOnboardingModalProps {
  open: boolean;
  onClose: () => void;
}

export interface CustomHexPickerProps {
  open: boolean;
  title: string;
  initialArgb: number;
  onPick: (argb: number) => void;
  onPreview?: (argb: number) => void;
  previewMode?: boolean;
  onClose: () => void;
}

export interface TempoPlusWebPlugin {
  isPluginInstalled: boolean;
  features: PlusFeatureItem[];
  PlusModal: ComponentType<PlusModalProps>;
  CustomHexPicker: ComponentType<CustomHexPickerProps>;
  ProfileThemeModal?: ComponentType<ProfileThemeModalProps> | null;
  PlusOnboardingModal?: ComponentType<PlusOnboardingModalProps> | null;
}
