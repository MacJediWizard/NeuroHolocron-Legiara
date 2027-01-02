import type { ReactNode } from "react";

export function MessageHoverMetadata({
  side,
  pinned = false,
  children,
}: {
  side: "start" | "end";
  pinned?: boolean;
  children: ReactNode;
}) {
  // Touch shows the rail in-flow below the bubble; hover-capable pointers reveal it on demand
  // beside the bubble's last line, so a reply taller than the screen can be answered from its end.
  // In a narrow transcript column, bubbles reclaim the side gutter and the hover rail tucks
  // beneath the bubble's bottom edge instead of clipping past the transcript.
  // 1.3125rem is half a one-line bubble, which keeps the rail centered on short messages.
  const reveal = pinned
    ? "pointer-events-auto opacity-100"
    : "pointer-events-auto opacity-100 [@media(hover:hover)_and_(pointer:fine)]:pointer-events-none [@media(hover:hover)_and_(pointer:fine)]:opacity-0 [@media(hover:hover)_and_(pointer:fine)]:group-hover/message:pointer-events-auto [@media(hover:hover)_and_(pointer:fine)]:group-hover/message:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:focus-within:pointer-events-auto [@media(hover:hover)_and_(pointer:fine)]:focus-within:opacity-100";
  const narrowHoverSide =
    side === "end"
      ? "@max-[36rem]/transcript:[@media(hover:hover)_and_(pointer:fine)]:start-0 @max-[36rem]/transcript:[@media(hover:hover)_and_(pointer:fine)]:ms-0"
      : "@max-[36rem]/transcript:[@media(hover:hover)_and_(pointer:fine)]:end-0 @max-[36rem]/transcript:[@media(hover:hover)_and_(pointer:fine)]:me-0";
  const narrowHover = `@max-[36rem]/transcript:[@media(hover:hover)_and_(pointer:fine)]:top-full @max-[36rem]/transcript:[@media(hover:hover)_and_(pointer:fine)]:translate-y-0 @max-[36rem]/transcript:[@media(hover:hover)_and_(pointer:fine)]:pt-1 @max-[36rem]/transcript:[@media(hover:hover)_and_(pointer:fine)]:[&>*]:rounded-full @max-[36rem]/transcript:[@media(hover:hover)_and_(pointer:fine)]:[&>*]:border @max-[36rem]/transcript:[@media(hover:hover)_and_(pointer:fine)]:[&>*]:border-border/60 @max-[36rem]/transcript:[@media(hover:hover)_and_(pointer:fine)]:[&>*]:bg-background/95 @max-[36rem]/transcript:[@media(hover:hover)_and_(pointer:fine)]:[&>*]:px-1 @max-[36rem]/transcript:[@media(hover:hover)_and_(pointer:fine)]:[&>*]:shadow-sm ${narrowHoverSide}`;

  return (
    <div
      data-testid="message-hover-rail"
      className={`absolute top-[max(50%,calc(100%_-_1.3125rem))] z-10 flex -translate-y-1/2 items-center transition-opacity ${reveal} ${
        side === "end" ? "start-full ms-1" : "end-full me-1"
      } ${narrowHover} [@media(hover:none)]:static [@media(hover:none)]:mt-1 [@media(hover:none)]:w-full [@media(hover:none)]:translate-y-0 ${
        side === "end"
          ? "[@media(hover:none)]:ms-0 [@media(hover:none)]:justify-start"
          : "[@media(hover:none)]:me-0 [@media(hover:none)]:justify-end"
      }`}
    >
      {children}
    </div>
  );
}
