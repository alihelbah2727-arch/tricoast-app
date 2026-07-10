import React, { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { Play, Info } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function HeroBanner({ titles }) {
  const [current, setCurrent] = useState(0);
  const featured = titles?.filter((t) => t.backdrop_url) || [];

  useEffect(() => {
    if (featured.length <= 1) return;
    const interval = setInterval(() => {
      setCurrent((c) => (c + 1) % featured.length);
    }, 8000);
    return () => clearInterval(interval);
  }, [featured.length]);

  if (featured.length === 0) {
    return (
      <div className="relative h-[70vh] bg-gradient-to-b from-gray-900 to-background flex items-center justify-center">
        <p className="text-gray-500 text-lg">Aucun titre en vedette</p>
      </div>
    );
  }

  const item = featured[current];

  return (
    <div className="relative h-[75vh] sm:h-[80vh] overflow-hidden">
      {/* Background image */}
      <div
        className="absolute inset-0 bg-center bg-cover transition-all duration-1000"
        style={{ backgroundImage: `url(${item.backdrop_url})` }}
      />
      {/* Gradients */}
      <div className="absolute inset-0 bg-gradient-to-t from-background via-background/40 to-transparent" />
      <div className="absolute inset-0 bg-gradient-to-r from-background/80 via-transparent to-transparent" />

      {/* Content */}
      <div className="relative h-full flex items-end pb-24 sm:pb-32 px-4 sm:px-8 lg:px-12 max-w-[1400px] mx-auto">
        <div className="max-w-xl space-y-4">
          <h1 className="text-3xl sm:text-5xl lg:text-6xl font-bold text-white font-heading leading-tight drop-shadow-lg">
            {item.name}
          </h1>
          <div className="flex items-center gap-3 text-sm text-gray-300">
            {item.year && <span>{item.year}</span>}
            {item.maturity_rating && (
              <span className="border border-gray-500 px-1.5 py-0.5 text-xs">{item.maturity_rating}</span>
            )}
            {item.duration && <span>{item.duration}</span>}
            {item.type === "series" && item.seasons && <span>{item.seasons} saison{item.seasons > 1 ? "s" : ""}</span>}
          </div>
          <p className="text-gray-300 text-sm sm:text-base line-clamp-3 leading-relaxed">
            {item.description}
          </p>
          <div className="flex items-center gap-3 pt-2">
            <Link to={`/title/${item.id}`}>
              <Button className="bg-white text-black hover:bg-white/90 font-semibold gap-2 px-6 h-11">
                <Play className="w-5 h-5 fill-black" /> Lecture
              </Button>
            </Link>
            <Link to={`/title/${item.id}`}>
              <Button variant="outline" className="border-white/30 text-white hover:bg-white/10 font-semibold gap-2 px-6 h-11">
                <Info className="w-5 h-5" /> Plus d'infos
              </Button>
            </Link>
          </div>

          {/* Dots */}
          {featured.length > 1 && (
            <div className="flex gap-1.5 pt-4">
              {featured.map((_, i) => (
                <button
                  key={i}
                  onClick={() => setCurrent(i)}
                  className={`h-1 rounded-full transition-all duration-300 ${
                    i === current ? "w-8 bg-red-600" : "w-4 bg-white/30"
                  }`}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}