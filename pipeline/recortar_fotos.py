"""
pipeline/recortar_fotos.py
Herramienta para detectar fotos de jugadoras con fondo sólido (blanco/estudio)
y recortarlas automáticamente con rembg (u2net_human_seg) dejándolas con fondo
transparente (PNG) y subiéndolas de nuevo a Supabase Storage.

Uso:
    .venv/bin/python -m pipeline.recortar_fotos [--limit N] [--revisar-todas]
"""

import argparse
import io
import logging
import os
import sys
import time
from typing import Dict, Any, List

import numpy as np
import requests
from PIL import Image, ImageFilter
from rembg import new_session, remove

from .config import BUCKET_PLAYER_PHOTOS
from .storage import Store, get_supabase_client

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("recortar_fotos")

_session = None


def get_rembg_session():
    global _session
    if _session is None:
        logger.info("Cargando modelo de segmentación humana u2net_human_seg...")
        _session = new_session("u2net_human_seg")
    return _session


def tiene_fondo_solido(img_bytes: bytes) -> bool:
    """Comprueba si la imagen tiene fondo opaco (esquinas superiores sin transparencia)."""
    try:
        im = Image.open(io.BytesIO(img_bytes)).convert("RGBA")
        width, height = im.size
        if width < 2 or height < 2:
            return False
        # Muestrear esquinas superiores: las fotos ya recortadas tienen alfa ~0 en las esquinas
        samples = [
            im.getpixel((0, 0)),
            im.getpixel((width - 1, 0)),
            im.getpixel((0, min(10, height - 1))),
            im.getpixel((width - 1, min(10, height - 1))),
        ]
        opaque_corners = sum(1 for _, _, _, a in samples if a > 200)
        return opaque_corners >= 3
    except Exception:
        return False


def procesar_recorte(img_bytes: bytes) -> bytes:
    """Quita el fondo con alpha matting + pymatting (descontaminación de color) para eliminar halos."""
    from pymatting import estimate_foreground_ml

    orig = Image.open(io.BytesIO(img_bytes)).convert("RGB")
    w, h = orig.size
    # Escalar x2 imágenes pequeñas para que los bordes curvos de la máscara salgan lisos
    if w < 400:
        orig_hi = orig.resize((w * 2, h * 2), Image.Resampling.LANCZOS)
    else:
        orig_hi = orig

    hi_buf = io.BytesIO()
    orig_hi.save(hi_buf, format="PNG")
    hi_bytes = hi_buf.getvalue()

    session = get_rembg_session()
    try:
        out = remove(
            hi_bytes,
            session=session,
            alpha_matting=True,
            alpha_matting_foreground_threshold=240,
            alpha_matting_background_threshold=15,
            alpha_matting_erode_size=10,
            post_process_mask=True,
        )
    except Exception:
        out = remove(hi_bytes, session=session, post_process_mask=True)

    im = Image.open(io.BytesIO(out)).convert("RGBA")
    # Erosionar ligeramente y suavizar el canal alfa para evitar puntas dentadas
    alpha_img = im.split()[3].filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(radius=0.8))
    alpha_f = np.asarray(alpha_img, dtype=np.float64) / 255.0
    # Limpiar ruido residual de fondo casi transparente
    alpha_f = np.clip((alpha_f - 0.12) / 0.88, 0.0, 1.0)

    # Descontaminación matemática del color de primer plano (elimina el halo blanco/gris del fondo)
    rgb_f = np.asarray(orig_hi, dtype=np.float64) / 255.0
    fg_f = estimate_foreground_ml(rgb_f, alpha_f)
    fg_u8 = np.clip(fg_f * 255.0, 0.0, 255.0).astype(np.uint8)
    a_u8 = np.clip(alpha_f * 255.0, 0.0, 255.0).astype(np.uint8)

    rgba = np.dstack([fg_u8, a_u8])
    result = Image.fromarray(rgba, "RGBA")
    buf = io.BytesIO()
    result.save(buf, format="PNG")
    return buf.getvalue()


def main():
    parser = argparse.ArgumentParser(description="Quita el fondo a las fotos de jugadoras en Supabase")
    parser.add_argument("--limit", type=int, default=0, help="Límite de fotos a procesar (0 = sin límite)")
    parser.add_argument("--revisar-todas", action="store_true", help="Revisar todas las fotos")
    args = parser.parse_args()

    client = get_supabase_client()
    store = Store(client)

    logger.info("Obteniendo lista de jugadoras con foto...")
    rows = store.select_all("players", "id, name, photo_url")
    con_foto = [r for r in rows if r.get("photo_url")]
    logger.info(f"Total jugadoras con foto: {len(con_foto)}")

    recortadas = 0
    errores = 0

    for idx, p in enumerate(con_foto, 1):
        if args.limit and recortadas >= args.limit:
            break

        url = p.get("photo_url")
        if not url:
            continue

        # Priorizar fotos que no sean PNG nativo o que tengan sufijo sospechoso
        # o si se pide revisar todas
        es_sospechosa = (
            args.revisar_todas
            or "_opta." in url
            or "_cz." in url
            or "_sd." in url
            or ".jpg" in url
            or "jpeg" in url
        )

        try:
            r = requests.get(url, timeout=12)
            if r.status_code != 200:
                continue

            orig_bytes = r.content

            if tiene_fondo_solido(orig_bytes):
                logger.info(f"[{idx}/{len(con_foto)}] Detectado fondo blanco en {p['name']} -> Recortando silueta...")
                t0 = time.time()
                trans_bytes = procesar_recorte(orig_bytes)
                dur = time.time() - t0

                # Subir PNG transparente
                file_name = f"{p['id']}_nobg.png"
                new_url = store.upload(BUCKET_PLAYER_PHOTOS, file_name, trans_bytes, "image/png")
                if new_url:
                    ts = int(time.time())
                    final_url = f"{new_url}?v={ts}"
                    store.update("players", {"photo_url": final_url}, id=p["id"])
                    recortadas += 1
                    logger.info(f"  ✓ Subida y actualizada ({dur:.1f}s): {p['name']}")
        except Exception as e:
            logger.warning(f"Error procesando foto de {p.get('name')}: {e}")
            errores += 1

    logger.info(f"Finalizado: {recortadas} fotos recortadas y actualizadas (errores: {errores})")


if __name__ == "__main__":
    main()

