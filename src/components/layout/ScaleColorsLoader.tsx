"use client";

import { useEffect } from "react";
import { useThemeContext } from "@/context/ThemeContext";
import { applyScaleColors } from "@/lib/scorePalette";

export const SCALE_EVENT = "sp-scale-colors";

/**
 * Loads the organisation's scale colours (Settings → Appearance) and applies them. The last ones seen are
 * cached, so normally they are right from the first render; when they differ, onChange remounts the page.
 */
export function ScaleColorsLoader({ onChange }: { onChange: () => void }) {
  const { currentClub } = useThemeContext();

  useEffect(() => {
    let alive = true;
    fetch("/api/settings", { headers: { "x-user-org-id": currentClub.id }, cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (alive && applyScaleColors(j.scaleColors)) onChange();
      })
      .catch(() => {});
    const onEvent = () => onChange();
    window.addEventListener(SCALE_EVENT, onEvent);
    return () => {
      alive = false;
      window.removeEventListener(SCALE_EVENT, onEvent);
    };
  }, [currentClub.id, onChange]);

  return null;
}
