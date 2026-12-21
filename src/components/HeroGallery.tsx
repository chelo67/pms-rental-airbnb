"use client";

import { useState } from "react";
import { Images, MapPin, Play, Star } from "lucide-react";

import { photoUrl, property } from "@/data/property";
import { useLanguage } from "@/hooks/use-language";
import { cn } from "@/lib/utils";

import { Lightbox } from "./Lightbox";
import { VideoModal } from "./VideoModal";

const overlayButton =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-card/95 px-4 text-sm font-medium text-foreground shadow-soft backdrop-blur-sm transition-colors hover:bg-card";

export function HeroGallery() {
  const { t, tr } = useLanguage();
  const [photoIndex, setPhotoIndex] = useState<number | null>(null);
  const [videoOpen, setVideoOpen] = useState(false);
  const { photos, rating } = property;
  const bento = photos.slice(0, 5);

  return (
    <section id="galeria" aria-label={t.nav.gallery} className="scroll-mt-24">
      <div className="mb-6 sm:mb-8">
        <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <MapPin className="size-4 shrink-0" aria-hidden />
          {tr(property.locationLabel)}
        </p>
        <h1 className="mt-2 font-display text-4xl leading-[1.05] tracking-tight text-balance sm:text-5xl lg:text-6xl">
          {tr(property.name)}
        </h1>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm sm:text-base">
            <p className="text-muted-foreground">{tr(property.tagline)}</p>
            <a href="#resenas" className="inline-flex items-center gap-1.5 font-medium">
              <Star className="size-4 fill-star text-star" aria-hidden />
              {rating.score.toFixed(1)}
              <span className="font-normal text-muted-foreground underline underline-offset-4">
                {t.hero.reviewsCount(rating.count)}
              </span>
            </a>
          </div>
          <button
            type="button"
            onClick={() => setVideoOpen(true)}
            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            <Play className="size-4 fill-current" aria-hidden />
            {t.hero.watchVideo}
          </button>
        </div>
      </div>

      <div className="relative">
        <div className="grid grid-cols-4 gap-1.5 overflow-hidden rounded-2xl sm:gap-2 md:h-[30rem] md:grid-rows-2">
          {bento.map((photo, i) => (
            <button
              key={photo.src}
              type="button"
              aria-label={t.hero.openPhoto(i + 1)}
              onClick={() => setPhotoIndex(i)}
              className={cn(
                "group relative overflow-hidden bg-muted",
                i === 0
                  ? "col-span-4 aspect-[4/3] md:col-span-2 md:row-span-2 md:aspect-auto"
                  : "aspect-square md:aspect-auto",
              )}
            >
              <img
                src={photoUrl(photo.src, i === 0 ? 1200 : 600)}
                alt={tr(photo.alt)}
                width={i === 0 ? 1200 : 600}
                height={i === 0 ? 900 : 600}
                {...(i === 0 ? { fetchPriority: "high" as const } : {})}
                className="size-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
              />
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setVideoOpen(true)}
          className={cn(overlayButton, "absolute top-3 left-3 md:top-auto md:bottom-4 md:left-4")}
        >
          <Play className="size-4 fill-current" aria-hidden />
          {t.hero.watchVideo}
        </button>
        <button
          type="button"
          onClick={() => setPhotoIndex(0)}
          className={cn(
            overlayButton,
            "mt-3 w-full border md:absolute md:right-4 md:bottom-4 md:mt-0 md:w-auto md:border-0",
          )}
        >
          <Images className="size-4" aria-hidden />
          {t.hero.viewAllPhotos(photos.length)}
        </button>
      </div>

      <Lightbox
        photos={photos}
        index={photoIndex}
        onChange={setPhotoIndex}
        onClose={() => setPhotoIndex(null)}
      />
      <VideoModal open={videoOpen} onClose={() => setVideoOpen(false)} />
    </section>
  );
}
