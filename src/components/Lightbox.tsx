"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { ChevronLeft, ChevronRight, X } from "lucide-react";

import { photoUrl, type Photo } from "@/data/property";
import { useLanguage } from "@/hooks/use-language";

type Props = {
  photos: Photo[];
  /** Index of the open photo, or null when closed. */
  index: number | null;
  onChange: (index: number) => void;
  onClose: () => void;
};

const arrowClass =
  "absolute top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-overlay-foreground/10 text-overlay-foreground transition-colors hover:bg-overlay-foreground/20";

export function Lightbox({ photos, index, onChange, onClose }: Props) {
  const { t, tr } = useLanguage();
  const total = photos.length;
  const photo = index === null ? undefined : photos[index];
  const go = (step: number) => {
    if (index !== null) onChange((index + step + total) % total);
  };

  return (
    <Dialog.Root open={photo !== undefined} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-overlay/95" />
        <Dialog.Content
          aria-describedby={undefined}
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft") go(-1);
            if (event.key === "ArrowRight") go(1);
          }}
          className="fixed inset-0 z-50 flex flex-col text-overlay-foreground outline-hidden"
        >
          <div className="flex items-center justify-between px-4 py-3 sm:px-6">
            <Dialog.Title className="sr-only">{t.hero.galleryTitle}</Dialog.Title>
            <p className="text-sm tabular-nums" aria-live="polite">
              {index !== null && t.hero.photoCounter(index + 1, total)}
            </p>
            <Dialog.Close
              aria-label={t.hero.close}
              className="flex size-11 items-center justify-center rounded-full transition-colors hover:bg-overlay-foreground/10"
            >
              <X className="size-5" />
            </Dialog.Close>
          </div>
          <div className="relative flex min-h-0 flex-1 items-center justify-center px-3 pb-4 sm:px-20 sm:pb-8">
            {photo && (
              <figure className="flex h-full min-h-0 w-full flex-col items-center justify-center gap-3">
                <img
                  key={photo.src}
                  src={photoUrl(photo.src, 1600)}
                  alt={tr(photo.alt)}
                  className="min-h-0 max-w-full rounded-lg object-contain"
                />
                <figcaption className="text-sm text-overlay-foreground/70">
                  {tr(photo.alt)}
                </figcaption>
              </figure>
            )}
            <button
              type="button"
              aria-label={t.hero.previous}
              onClick={() => go(-1)}
              className={`${arrowClass} left-3 sm:left-6`}
            >
              <ChevronLeft className="size-5" />
            </button>
            <button
              type="button"
              aria-label={t.hero.next}
              onClick={() => go(1)}
              className={`${arrowClass} right-3 sm:right-6`}
            >
              <ChevronRight className="size-5" />
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
