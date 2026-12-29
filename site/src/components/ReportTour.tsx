import { useEffect, useId, useRef, useState } from "react";
import type { ReportTourSection } from "../content/types";
import { Icon } from "./Icon";
import { InlineText } from "./InlineText";
import { Container, ThemedImage } from "./primitives";
import { TabList } from "./TabList";

/**
 * One looping video, laid over its still. It loads and plays only while it
 * is on screen; a video of the other theme is not displayed, so it never is.
 */
function TourVideo({ still, playing, onBlocked, className }: { still: string; playing: boolean; onBlocked: () => void; className: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const base = still.replace(/\.png$/, "");

  useEffect(() => {
    const video = ref.current;
    if (!video || !playing) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return video.pause();
        // an interrupted play() also rejects; only a browser's refusal counts
        video.play().catch((error: unknown) => {
          if ((error as Error).name === "NotAllowedError") onBlocked();
        });
      },
      { threshold: 0.25 },
    );
    observer.observe(video);
    return () => {
      observer.disconnect();
      video.pause();
    };
  }, [playing, onBlocked]);

  return (
    // the still under it has the text alternative
    <video ref={ref} muted loop playsInline preload="none" aria-hidden="true" tabIndex={-1} className={`absolute inset-0 size-full ${className}`}>
      <source src={`${base}.webm`} type="video/webm" />
      <source src={`${base}.mp4`} type="video/mp4" />
    </video>
  );
}

/**
 * The reports in use, one tab each. The prerendered page has the still
 * only; the videos start in the browser, unless the visitor prefers
 * reduced motion. The frame is a surface-colored mat with a strong border,
 * so a light report still has an edge on the cream page, and a dark one on
 * the dark page.
 */
export function ReportTour({ section }: { section: ReportTourSection }) {
  const [active, setActive] = useState(0);
  const [playing, setPlaying] = useState(false);
  // a video element exists from the first time it plays, so pausing keeps its frame
  const [started, setStarted] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [stop] = useState(() => () => setPlaying(false));
  const id = useId();

  useEffect(() => {
    setMounted(true);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setStarted(true);
    setPlaying(true);
  }, []);

  const { image } = section.views[active];
  const toggle = () => {
    setStarted(true);
    setPlaying(!playing);
  };

  return (
    <section aria-label="The reports" className="pb-20 sm:pb-28">
      <Container>
        <figure className="mx-auto max-w-5xl">
          <div className="mb-4 text-center">
            <TabList id={id} label="Reports" tabs={section.views.map((view) => view.label)} active={active} onSelect={setActive} />
          </div>
          <div
            role="tabpanel"
            id={`${id}-panel`}
            aria-labelledby={`${id}-tab-${active}`}
            className="rounded-[20px] border border-border-strong bg-surface p-2 shadow-frame sm:p-3"
          >
            <div className="relative overflow-hidden rounded-xl border border-border-subtle bg-card">
              <ThemedImage key={image.src} image={image} className="h-auto w-full" />
              {started && (
                <TourVideo key={`${image.src}-video`} still={image.src} playing={playing} onBlocked={stop} className={image.srcDark ? "dark:hidden" : ""} />
              )}
              {started && image.srcDark && (
                <TourVideo key={`${image.srcDark}-video`} still={image.srcDark} playing={playing} onBlocked={stop} className="hidden dark:block" />
              )}
              {mounted && (
                <button
                  type="button"
                  onClick={toggle}
                  aria-label={playing ? "Pause the video" : "Play the video"}
                  className="absolute right-2 bottom-2 inline-flex size-11 items-center justify-center rounded-full border border-border-strong bg-card text-content shadow-sm transition-colors hover:border-content/40 sm:right-3 sm:bottom-3"
                >
                  <Icon name={playing ? "pause" : "play"} className="size-5" />
                </button>
              )}
            </div>
          </div>
          {section.caption && (
            <figcaption className="mx-auto mt-5 max-w-2xl text-center text-sm leading-relaxed text-muted">
              <InlineText text={section.caption} />
            </figcaption>
          )}
        </figure>
      </Container>
    </section>
  );
}
