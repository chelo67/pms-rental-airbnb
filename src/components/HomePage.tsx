"use client";

import { AiConcierge } from "@/components/AiConcierge";
import { Amenities } from "@/components/Amenities";
import { BookingCard } from "@/components/BookingCard";
import { Footer } from "@/components/Footer";
import { HeroGallery } from "@/components/HeroGallery";
import { HouseRules } from "@/components/HouseRules";
import { Location } from "@/components/Location";
import { MobileBookingBar } from "@/components/MobileBookingBar";
import { Navbar } from "@/components/Navbar";
import { PropertySummary } from "@/components/PropertySummary";
import { Reviews } from "@/components/Reviews";
import { useBooking } from "@/hooks/use-booking";

export function HomePage() {
  // One booking state feeds both the desktop card and the phone bar.
  const booking = useBooking();

  return (
    <div id="top" className="min-h-screen pb-20 lg:pb-0">
      <Navbar />
      <main className="mx-auto max-w-6xl px-4 pt-24 sm:px-6 sm:pt-28">
        <HeroGallery />
        <div className="mt-10 grid gap-12 lg:grid-cols-[minmax(0,1fr)_23rem]">
          <div className="min-w-0 space-y-12">
            <PropertySummary />
            <Amenities />
            <HouseRules />
            <Location />
            <Reviews />
          </div>
          <aside className="hidden lg:block">
            <div className="sticky top-24 max-h-[calc(100dvh-7rem)] overflow-y-auto rounded-3xl border bg-card p-6 shadow-soft">
              <BookingCard booking={booking} />
            </div>
          </aside>
        </div>
      </main>
      <Footer />
      <MobileBookingBar booking={booking} />
      <AiConcierge />
    </div>
  );
}
