import React, { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import TitleCard from "@/components/TitleCard";
import { Loader2, Heart, Compass } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";

export default function Favorites() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      base44.entities.MyList.list("-created_date", 100),
      base44.entities.Title.list("-created_date", 200),
    ]).then(([listData, titlesData]) => {
      const titleMap = {};
      titlesData.forEach((t) => (titleMap[t.id] = t));
      const mapped = listData.map((l) => titleMap[l.title_id]).filter(Boolean);
      setItems(mapped);
    }).finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-red-600" />
      </div>
    );
  }

  return (
    <div className="pt-24 pb-16 px-4 sm:px-8 lg:px-12 max-w-[1400px] mx-auto">
      <div className="flex items-center gap-3 mb-8">
        <Heart className="w-7 h-7 text-red-600 fill-red-600" />
        <h1 className="text-3xl font-bold text-white font-heading">Mes Favoris</h1>
      </div>

      {items.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-24 gap-4">
          <Heart className="w-16 h-16 text-gray-700" />
          <p className="text-gray-400 text-lg">Aucun favori pour le moment</p>
          <p className="text-gray-500 text-sm">Ajoutez des titres à votre liste depuis les pages de détail</p>
          <Link to="/browse">
            <Button className="bg-red-600 hover:bg-red-700 text-white gap-2 mt-2">
              <Compass className="w-4 h-4" /> Explorer le catalogue
            </Button>
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3 sm:gap-4">
          {items.map((title) => (
            <TitleCard key={title.id} title={title} />
          ))}
        </div>
      )}
    </div>
  );
}