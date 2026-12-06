/**
 * Formato compacto para mandar miles de objetos iguales (el listado de jugadoras: ~20k filas).
 *
 * En JSON normal cada fila repite el nombre de sus ~45 campos y las mismas URLs de escudo y logo miles de
 * veces (24 MB). Aquí van los nombres una vez (`keys`), cada fila es un array de valores en ese orden y los
 * textos que se repiten (`dictKeys`) son un índice a `dict`. `decodeRows` devuelve los mismos objetos.
 */
export type CompactRows = {
  keys: string[];
  dictKeys: string[];
  dict: string[];
  rows: unknown[][];
};

export function encodeRows(items: Record<string, unknown>[], dictKeys: string[], omit: string[] = []): CompactRows {
  const omitSet = new Set(omit);
  const keySet = new Set<string>();
  for (const it of items) for (const k of Object.keys(it)) if (!omitSet.has(k)) keySet.add(k);
  const keys = Array.from(keySet);
  const dictKeySet = new Set(dictKeys.filter((k) => keySet.has(k)));
  const dict: string[] = [];
  const index = new Map<string, number>();
  const ref = (v: string) => {
    let i = index.get(v);
    if (i === undefined) {
      i = dict.length;
      dict.push(v);
      index.set(v, i);
    }
    return i;
  };
  const rows = items.map((it) =>
    keys.map((k) => {
      const v = it[k];
      if (v === undefined) return null;
      return dictKeySet.has(k) && typeof v === "string" ? ref(v) : v;
    })
  );
  return { keys, dictKeys: Array.from(dictKeySet), dict, rows };
}

export function decodeRows<T = Record<string, unknown>>(c: CompactRows): T[] {
  const isDict = c.keys.map((k) => c.dictKeys.includes(k));
  return c.rows.map((row) => {
    const o: Record<string, unknown> = {};
    for (let i = 0; i < c.keys.length; i++) {
      const v = row[i];
      o[c.keys[i]] = isDict[i] && typeof v === "number" ? c.dict[v] : v;
    }
    return o as T;
  });
}
