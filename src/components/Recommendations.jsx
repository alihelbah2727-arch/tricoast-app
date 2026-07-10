import React, { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import TitleRow from "@/components/TitleRow";
import { Loader2 } from "lucide-react";

export default function Recommendations() {
  const [recs, setRecs] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      base44.entities.MyList.list("-created_date", 50),
      base44.entities.WatchProgress.list("-updated_date", 20),
      base44.entities.Title.list("-created_date", 200),
    ]).then(([listData, progressData, allTitles]) => {
      const titleMap = {};
      allTitles.forEach((t) => (titleMap[t.id] = t));

      // Collect genres the user is interested in
      const interactedIds = new Set([
        ...listData.map((l) => l.title_id),
        ...progressData.map((p) => p.title_id),
      ]);

      const genreCount = {};
      interactedIds.forEach((id) => {
        const t = titleMap[id];
        if (t) {
          (t.genre || []).forEach((g) => {
            genreCount[g] = (genreCount[g] || 0) + 1;
          });
        }
      });

      if (Object.keys(genreCount).length === 0) {
        setRecs([]);
        setLoading(false);
        return;
      }

      // Score titles by matching genres, exclude already seen
      const scored = allTitles
        .filter((t) => !interactedIds.has(t.id))
        .map((t) => ({
          ...t,
          score: (t.genre || []).reduce((acc, g) => acc + (genreCount[g] || 0), 0),
        }))
        .filter((t) => t.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 20);

      setRecs(scored);
    }).finally(() => setLoading(false));
  }, []);

  if (loading || recs.length === 0) return null;

  return (
    <div className="-mx-0">
      <TitleRow label="✨ Recommandés pour vous" titles={recs} />
    </div>
  );
}