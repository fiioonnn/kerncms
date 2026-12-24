import { Play } from "lucide-react";
import { cn } from "@/lib/utils";

/** Still picture of a video: the browser loads only the start of the file and shows a frame from it. */
export function VideoThumb({ src, label, className, style }: { src: string; label?: string; className?: string; style?: React.CSSProperties }) {
  return (
    <div className={cn("relative overflow-hidden bg-subtle", className)} style={style}>
      <video src={`${src}#t=0.1`} aria-label={label || undefined} aria-hidden={!label || undefined} tabIndex={-1} muted playsInline preload="metadata" className="pointer-events-none absolute inset-0 size-full object-cover" />
      <span aria-hidden className="absolute top-1/2 left-1/2 flex size-10 -translate-1/2 items-center justify-center rounded-full bg-black/55 text-white">
        <Play className="size-5 translate-x-px fill-current" strokeWidth={1.75} />
      </span>
    </div>
  );
}
