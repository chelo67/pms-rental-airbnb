"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";

import { photoUrl, property } from "@/data/property";
import { useLanguage } from "@/hooks/use-language";

export function VideoModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useLanguage();

  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-overlay/90" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed top-1/2 left-1/2 z-50 w-[min(60rem,calc(100vw-1.5rem))] -translate-x-1/2 -translate-y-1/2 text-overlay-foreground outline-hidden"
        >
          <div className="mb-2 flex items-center justify-between">
            <Dialog.Title className="font-display text-lg">{t.hero.videoTitle}</Dialog.Title>
            <Dialog.Close
              aria-label={t.hero.close}
              className="flex size-11 items-center justify-center rounded-full transition-colors hover:bg-overlay-foreground/10"
            >
              <X className="size-5" />
            </Dialog.Close>
          </div>
          {/* Mounted only while open, so the video downloads nothing until requested. */}
          <video
            src={property.video.src}
            poster={photoUrl(property.video.poster, 1200)}
            controls
            autoPlay
            muted
            playsInline
            className="aspect-video w-full rounded-xl bg-overlay object-cover"
          />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
