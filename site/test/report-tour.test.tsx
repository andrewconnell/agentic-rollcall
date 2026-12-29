// @vitest-environment happy-dom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReportTour } from "../src/components/ReportTour";
import { mount } from "./dom";

const image = (src: string, srcDark?: string) => ({ src, ...(srcDark ? { srcDark } : {}), alt: src, width: 10, height: 5 });
const section = { views: [{ label: "One", image: image("a.png", "a-dark.png") }, { label: "Two", image: image("b.png") }], caption: "Both." };

let see: Array<(on: boolean) => void> = [];
const play = vi.fn(() => Promise.resolve());
const pause = vi.fn();
const motion = (reduce: boolean) => vi.stubGlobal("matchMedia", (query: string) => ({ matches: reduce && query.includes("reduced-motion") }));

beforeEach(() => {
  see = [];
  play.mockReset().mockResolvedValue(undefined);
  pause.mockReset();
  vi.stubGlobal("IntersectionObserver", class {
    constructor(callback: (entries: Array<{ isIntersecting: boolean }>) => void) {
      see.push((on) => callback([{ isIntersecting: on }]));
    }
    observe() {}
    disconnect() {}
  });
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(play);
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(pause);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const button = (root: HTMLElement) => root.querySelector<HTMLButtonElement>("button[aria-label$='video']");
const sources = (root: HTMLElement) => [...root.querySelectorAll("source")].map((s) => s.getAttribute("src"));

describe("ReportTour", () => {
  it("plays a video only while it is on screen", () => {
    motion(false);
    const { container, unmount } = mount(<ReportTour section={section} />);
    expect(sources(container)).toEqual(["a.webm", "a.mp4", "a-dark.webm", "a-dark.mp4"]);
    for (const video of container.querySelectorAll("video")) expect(video.getAttribute("preload")).toBe("none");
    expect(play).not.toHaveBeenCalled();
    act(() => see[0]?.(true));
    expect(play).toHaveBeenCalledTimes(1);
    act(() => see[0]?.(false));
    expect(pause).toHaveBeenCalledTimes(1);
    unmount();
  });

  it("switches reports by tab, and keeps a pause across them", () => {
    motion(false);
    const { container, unmount } = mount(<ReportTour section={section} />);
    act(() => button(container)?.click());
    expect(button(container)?.getAttribute("aria-label")).toBe("Play the video");
    act(() => container.querySelectorAll<HTMLElement>('[role="tab"]')[1]?.click());
    expect(container.querySelector("img")?.getAttribute("src")).toBe("b.png");
    expect(sources(container)).toEqual(["b.webm", "b.mp4"]);
    expect(button(container)?.getAttribute("aria-label")).toBe("Play the video");
    unmount();
  });

  it("shows only the still with reduced motion, until the visitor plays it", () => {
    motion(true);
    const { container, unmount } = mount(<ReportTour section={section} />);
    expect(container.querySelector("video")).toBeNull();
    act(() => button(container)?.click());
    expect(container.querySelectorAll("video")).toHaveLength(2);
    expect(button(container)?.getAttribute("aria-label")).toBe("Pause the video");
    unmount();
  });

  it("offers play when the browser refuses to start, but not when a start is interrupted", async () => {
    motion(false);
    const { container, unmount } = mount(<ReportTour section={section} />);
    play.mockRejectedValueOnce(new DOMException("x", "AbortError"));
    await act(async () => see[0]?.(true));
    expect(button(container)?.getAttribute("aria-label")).toBe("Pause the video");
    play.mockRejectedValueOnce(new DOMException("x", "NotAllowedError"));
    await act(async () => see[0]?.(true));
    expect(button(container)?.getAttribute("aria-label")).toBe("Play the video");
    unmount();
  });
});
