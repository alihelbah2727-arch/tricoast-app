import React, { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Link } from "react-router-dom";
import { Play, X } from "lucide-react";

export default function ContinueWatching() {
  const [items, setItems] = useState([]);

  useEffect(() => {
    Promise.all([
      base44.entities.WatchProgress.filter({ completed: false }, "-updated_date", 10),
      base44.entities.Title.list("-created_date", 200),
    ]).then(([progData, titlesData]) => {
      const titleMap = {};
      titlesData.forEach((t) => (titleMap[t.id] = t));
      const mapped = progData
        .map((p) => ({ ...p, title: titleMap[p.title_id] }))
        .filter((p) => p.title && p.progress_seconds > 0);
      setItems(mapped);
    });
  }, []);

  const remove = async (id, e) => {
    e.preventDefault();
    await base44.entities.WatchProgress.delete(id);
    setItems((prev) => prev.filter((i) => i.id !== id));
  };

  if (items.length === 0) return null;

  return (
    <div className="mb-8">
      <h2 className="text-lg sm:text-xl font-bold text-white mb-3 px-4 sm:px-8 lg:px-12">
        Continuer à regarder
      </h2>
      <div className="flex gap-3 overflow-x-auto px-4 sm:px-8 lg:px-12 pb-2" style={{ scrollbarWidth: "none" }}>
        {items.map((item) => {
          const pct = item.duration_seconds ? Math.min(100, (item.progress_seconds / item.duration_seconds) * 100) : 0;
          return (
            <Link
              key={item.id}
              to={`/title/${item.title_id}`}
              className="relative flex-shrink-0 w-[200px] sm:w-[240px] group rounded-md overflow-hidden"
            >
              <div className="aspect-video bg-gray-800 overflow-hidden">
                {item.title.backdrop_url || item.title.poster_url ? (
                  <img
                    src={item.title.backdrop_url || item.title.poster_url}
                    alt={item.title.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-gray-900">
                    <Play className="w-8 h-8 text-gray-600" />
                  </div>
                )}
                {/* Overlay */}
                <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                  <div className="w-10 h-10 rounded-full bg-white/90 flex items-center justify-center">
                    <Play className="w-5 h-5 text-black fill-black" />
                  </div>
                </div>
              </div>
              {/* Progress bar */}
              <div className="absolute bottom-0 left-0 right-0 h-1 bg-gray-700">
                <div className="h-full bg-red-600" style={{ width: `${pct}%` }} />
              </div>
              {/* Title */}
              <div className="absolute bottom-2 left-2 right-6">
                <p className="text-white text-xs font-medium line-clamp-1 drop-shadow">{item.title.name}</p>
              </div>
              {/* Remove */}
              <button
                onClick={(e) => remove(item.id, e)}
                className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/60 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity hover:bg-black/80"
              >
                <X className="w-3 h-3 text-white" />
              </button>
            </Link>
          );
        })}
      </div>
    </div>
  );
}