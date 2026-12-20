import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

function extractYouTubeId(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.hostname.includes("youtu.be")) {
      return u.pathname.replace(/^\//, "").split("/")[0] || null;
    }
    if (u.hostname.includes("youtube.com")) {
      if (u.pathname.startsWith("/shorts/")) return u.pathname.split("/")[2] || null;
      if (u.pathname.startsWith("/embed/")) return u.pathname.split("/")[2] || null;
      return u.searchParams.get("v");
    }
  } catch {
    return null;
  }
  return null;
}

function extractVimeoId(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.hostname.includes("vimeo.com")) {
      const parts = u.pathname.split("/").filter(Boolean);
      const id = parts.find((p) => /^\d+$/.test(p));
      return id || null;
    }
  } catch {
    return null;
  }
  return null;
}

export async function GET(req: NextRequest) {
  const rawUrl = new URL(req.url).searchParams.get("url") || "";
  if (!rawUrl) {
    return NextResponse.json({ error: "Missing url" }, { status: 400 });
  }

  const ytId = extractYouTubeId(rawUrl);
  if (ytId) {
    let title = "YouTube Clip";
    let thumbnailUrl = `https://img.youtube.com/vi/${ytId}/hqdefault.jpg`;
    try {
      const res = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(rawUrl)}&format=json`, {
        signal: AbortSignal.timeout(3500),
      });
      if (res.ok) {
        const j = await res.json();
        if (j.title) title = j.title;
        if (j.thumbnail_url) thumbnailUrl = j.thumbnail_url;
      }
    } catch {}
    return NextResponse.json({
      provider: "youtube",
      title,
      thumbnailUrl,
      embedUrl: `https://www.youtube.com/embed/${ytId}?autoplay=1`,
      isDirectVideo: false,
    });
  }

  const vimeoId = extractVimeoId(rawUrl);
  if (vimeoId) {
    let title = "Vimeo Clip";
    let thumbnailUrl: string | null = null;
    try {
      const res = await fetch(`https://vimeo.com/api/oembed.json?url=${encodeURIComponent(rawUrl)}`, {
        signal: AbortSignal.timeout(3500),
      });
      if (res.ok) {
        const j = await res.json();
        if (j.title) title = j.title;
        if (j.thumbnail_url) thumbnailUrl = j.thumbnail_url;
      }
    } catch {}
    return NextResponse.json({
      provider: "vimeo",
      title,
      thumbnailUrl,
      embedUrl: `https://player.vimeo.com/video/${vimeoId}?autoplay=1`,
      isDirectVideo: false,
    });
  }

  const isMp4 = /\.(mp4|webm|mov)(\?|$)/i.test(rawUrl);
  return NextResponse.json({
    provider: isMp4 ? "mp4" : "link",
    title: isMp4 ? "Match Clip" : "External Video",
    thumbnailUrl: null,
    embedUrl: rawUrl,
    isDirectVideo: isMp4,
  });
}
