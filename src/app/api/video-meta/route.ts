import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

function parseYouTubeId(url: string): string | null {
  const m = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/);
  return m ? m[1] : null;
}

function parseVimeoId(url: string): string | null {
  const m = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  return m ? m[1] : null;
}

export async function GET(req: NextRequest) {
  const raw = (req.nextUrl.searchParams.get("url") || "").trim();
  if (!raw) return NextResponse.json({ error: "Missing url" }, { status: 400 });

  const lower = raw.toLowerCase();
  const isDirectVideo = /\.(mp4|mov|webm|m4v)(\?|$)/i.test(lower) || lower.includes("/storage/v1/object/");

  if (isDirectVideo) {
    return NextResponse.json({
      url: raw,
      embedUrl: raw,
      isDirectVideo: true,
      provider: "MP4",
      title: raw.split("/").pop()?.split("?")[0] || "Video clip",
      thumbnailUrl: null,
      duration: null,
    });
  }

  const ytId = parseYouTubeId(raw);
  if (ytId) {
    const embedUrl = `https://www.youtube.com/embed/${ytId}?autoplay=1`;
    const fallbackThumb = `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;
    try {
      const res = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(raw)}&format=json`,
        { signal: AbortSignal.timeout(4000) }
      );
      if (res.ok) {
        const j = await res.json();
        return NextResponse.json({
          url: raw,
          embedUrl,
          isDirectVideo: false,
          provider: "YOUTUBE",
          title: j.title || "YouTube clip",
          thumbnailUrl: j.thumbnail_url || fallbackThumb,
          duration: null,
        });
      }
    } catch {}
    return NextResponse.json({
      url: raw,
      embedUrl,
      isDirectVideo: false,
      provider: "YOUTUBE",
      title: "YouTube clip",
      thumbnailUrl: fallbackThumb,
      duration: null,
    });
  }

  const vimeoId = parseVimeoId(raw);
  if (vimeoId) {
    const embedUrl = `https://player.vimeo.com/video/${vimeoId}?autoplay=1`;
    try {
      const res = await fetch(
        `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(raw)}`,
        { signal: AbortSignal.timeout(4000) }
      );
      if (res.ok) {
        const j = await res.json();
        const dur =
          typeof j.duration === "number"
            ? `${Math.floor(j.duration / 60)}:${String(j.duration % 60).padStart(2, "0")}`
            : null;
        return NextResponse.json({
          url: raw,
          embedUrl,
          isDirectVideo: false,
          provider: "VIMEO",
          title: j.title || "Vimeo clip",
          thumbnailUrl: j.thumbnail_url || null,
          duration: dur,
        });
      }
    } catch {}
    return NextResponse.json({
      url: raw,
      embedUrl,
      isDirectVideo: false,
      provider: "VIMEO",
      title: "Vimeo clip",
      thumbnailUrl: null,
      duration: null,
    });
  }

  const provider = lower.includes("wyscout") ? "WYSCOUT" : "LINK";
  return NextResponse.json({
    url: raw,
    embedUrl: raw,
    isDirectVideo: false,
    provider,
    title: `${provider} clip`,
    thumbnailUrl: null,
    duration: null,
  });
}
