"use client";

import React, { useEffect, useState } from "react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Tags, Pencil, Trash2, Check, X, Eye, EyeOff } from "lucide-react";

interface TagItem {
  id: string;
  kind: "tag" | "weakness" | "profile";
  category: string;
  label: string;
  active: boolean;
}

export const TagLibraryManager: React.FC = () => {
  const [items, setItems] = useState<TagItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState("");

  const load = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/tag-library");
      const j = await res.json();
      setItems(j.items || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleRename = async (id: string) => {
    if (!editLabel.trim()) return;
    const res = await fetch("/api/tag-library", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, label: editLabel.trim() }),
    });
    if (res.ok) {
      setEditingId(null);
      load();
    }
  };

  const handleToggleActive = async (item: TagItem) => {
    const res = await fetch("/api/tag-library", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: item.id, active: !item.active }),
    });
    if (res.ok) load();
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this custom library item? Existing reports will keep their stored text.")) return;
    const res = await fetch(`/api/tag-library?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) load();
  };

  return (
    <Card>
      <CardHeader className="py-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Tags className="w-4 h-4 text-primary" />
            <CardTitle className="text-sm">Club Tag Library</CardTitle>
          </div>
          <Badge variant="outline" size="sm">{items.length} custom items</Badge>
        </div>
        <CardDescription>
          Manage custom tags, weaknesses, and positional profiles created by scouts. Deleting items does not break older reports.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {loading ? (
          <p className="text-xs text-muted-foreground">Loading tag library...</p>
        ) : items.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No custom tags, weaknesses, or profiles added yet. Scouts can create them directly inside the Full Report editor.
          </p>
        ) : (
          <div className="divide-y divide-border/40 text-xs">
            {items.map((item) => (
              <div key={item.id} className="py-2 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <Badge variant={item.kind === "weakness" ? "destructive" : item.kind === "profile" ? "warning" : "default"} size="sm">
                    {item.kind}
                  </Badge>
                  <span className="text-muted-foreground">{item.category}</span>
                  {editingId === item.id ? (
                    <input
                      type="text"
                      value={editLabel}
                      onChange={(e) => setEditLabel(e.target.value)}
                      className="px-2 py-0.5 rounded bg-navy-950 border border-primary text-white text-xs"
                    />
                  ) : (
                    <span className={`font-semibold ${item.active ? "text-white" : "line-through text-muted-foreground"}`}>
                      {item.label}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {editingId === item.id ? (
                    <>
                      <Button variant="outline" size="xs" onClick={() => handleRename(item.id)}>
                        <Check className="w-3 h-3 text-emerald-400" />
                      </Button>
                      <Button variant="ghost" size="xs" onClick={() => setEditingId(null)}>
                        <X className="w-3 h-3" />
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button
                        variant="ghost"
                        size="xs"
                        title="Rename"
                        onClick={() => {
                          setEditingId(item.id);
                          setEditLabel(item.label);
                        }}
                      >
                        <Pencil className="w-3 h-3" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="xs"
                        title={item.active ? "Deactivate" : "Reactivate"}
                        onClick={() => handleToggleActive(item)}
                      >
                        {item.active ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                      </Button>
                      <Button variant="ghost" size="xs" title="Delete" onClick={() => handleDelete(item.id)}>
                        <Trash2 className="w-3 h-3 text-rose-400" />
                      </Button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
};
