import React, { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import HeroBanner from "@/components/HeroBanner";
import TitleRow from "@/components/TitleRow";
import ContinueWatching from "@/components/ContinueWatching";
import Recommendations from "@/components/Recommendations";
import { Loader2 } from "lucide-react";

export default function Home() {
  const [titles, setTitles] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    base44.entities.Title.list("-created_date", 100)
      .then(setTitles)
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-red-600" />
      </div>
    );
  }

  const featured = titles.filter((t) => t.featured);
  const heroTitles = featured.length > 0 ? featured : titles.slice(0, 5);
  const movies = titles.filter((t) => t.type === "movie");
  const series = titles.filter((t) => t.type === "series");

  const byGenre = {};
  titles.forEach((t) => {
    (t.genre || []).forEach((g) => {
      if (!byGenre[g]) byGenre[g] = [];
      byGenre[g].push(t);
    });
  });

  return (
    <div className="-mt-16">
      <HeroBanner titles={heroTitles} />
      <div className="-mt-24 relative z-10 pb-16 space-y-2">
        <ContinueWatching />
        <Recommendations />
        <TitleRow label="Tendances" titles={titles.slice(0, 20)} />
        {movies.length > 0 && <TitleRow label="Films populaires" titles={movies} />}
        {series.length > 0 && <TitleRow label="Séries du moment" titles={series} />}
        {Object.entries(byGenre).map(([genre, items]) => (
          <TitleRow key={genre} label={genre} titles={items} />
        ))}
      </div>
    </div>
  );
}