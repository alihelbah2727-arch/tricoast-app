import React from "react";
import { Link } from "react-router-dom";
import { Play, Star } from "lucide-react";

export default function TitleCard({ title }) {
  return (
    <Link
      to={`/title/${title.id}`}
      className="group relative flex-shrink-0 w-[140px] sm:w-[180px] md:w-[200px] rounded-md overflow-hidden cursor-pointer"
    >
      <div className="aspect-[2/3] bg-muted overflow-hidden">
        {title.poster_url ? (
          <img
            src={title.poster_url}
            alt={title.name}
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-110"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-gray-800 to-gray-900">
            <Play className="w-8 h-8 text-gray-600" />
          </div>
        )}
      </div>

      {/* Hover overlay */}
      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex flex-col justify-end p-3">
        <p className="text-white text-sm font-semibold line-clamp-2 leading-tight">{title.name}</p>
        <div className="flex items-center gap-2 mt-1">
          {title.rating && (
            <span className="flex items-center gap-0.5 text-yellow-400 text-xs">
              <Star className="w-3 h-3 fill-yellow-400" />
              {title.rating}
            </span>
          )}
          {title.year && <span className="text-gray-400 text-xs">{title.year}</span>}
        </div>
        <span className="text-xs text-gray-400 capitalize mt-0.5">
          {title.type === "movie" ? "Film" : "Série"}
        </span>
      </div>
    </Link>
  );
}