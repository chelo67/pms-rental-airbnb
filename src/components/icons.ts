import {
  AirVent,
  ArrowUpDown,
  Bath,
  BedDouble,
  CigaretteOff,
  Coffee,
  CookingPot,
  KeyRound,
  LogIn,
  LogOut,
  PartyPopper,
  PawPrint,
  ShoppingBasket,
  Sofa,
  Sun,
  TrainFront,
  Trees,
  Tv,
  Users,
  Wifi,
  Wine,
  type LucideIcon,
} from "lucide-react";

import type { AmenityIcon, NearbyIcon, RuleIcon, SummaryIcon } from "@/data/property";

export const amenityIcons: Record<AmenityIcon, LucideIcon> = {
  wifi: Wifi,
  air: AirVent,
  kitchen: CookingPot,
  lock: KeyRound,
  balcony: Sun,
  tv: Tv,
  coffee: Coffee,
  elevator: ArrowUpDown,
};

export const ruleIcons: Record<RuleIcon, LucideIcon> = {
  checkin: LogIn,
  checkout: LogOut,
  smoking: CigaretteOff,
  parties: PartyPopper,
  pets: PawPrint,
};

export const summaryIcons: Record<SummaryIcon, LucideIcon> = {
  guests: Users,
  bedroom: BedDouble,
  beds: Sofa,
  bath: Bath,
};

export const nearbyIcons: Record<NearbyIcon, LucideIcon> = {
  subway: TrainFront,
  market: ShoppingBasket,
  cafe: Coffee,
  bar: Wine,
  park: Trees,
};
