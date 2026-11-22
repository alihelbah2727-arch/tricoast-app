import React, { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import TitleCard from "@/components/TitleCard";
import { Loader2, Heart } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";

export default function MyList() {
  const [titles, setTitles] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      const listItems = await base44.entities.MyList.list("-created_date", 100);
      if (listItems.length === 0) {
        setTitles([]);
        setLoading(false);
        return;
      }
      const allTitles = await base44.entities.Title.list("-created_date", 200);
      const titleMap = {};
      allTitles.forEach((t) => (titleMap[t.id] = t));
      const myTitles = listItems
        .map((item) => titleMap[item.title_id])
        .filter(Boolean);
      setTitles(myTitles);
      setLoading(false);
    }
    load();
  }, []);

  return (
    <div className="pt-20 pb-16 px-4 sm:px-8 lg:px-12 max-w-[1400px] mx-auto">
      <h1 className="text-2xl sm:text-3xl font-bold text-white font-heading mb-8">Ma Liste</h1>

      {loading ? (
        <div className="flex justify-center py-20">
          <Loader2 className="w-8 h-8 animate-spin text-red-600" />
        </div>
      ) : titles.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 space-y-4">
          <Heart className="w-16 h-16 text-gray-700" />
          <p className="text-gray-400 text-lg">Votre liste est vide</p>
          <p className="text-gray-500 text-sm">Ajoutez des films et séries pour les retrouver ici</p>
          <Link to="/browse">
            <Button className="bg-red-600 hover:bg-red-700 text-white mt-2">Explorer le catalogue</Button>
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3 sm:gap-4">
          {titles.map((t) => (
            <TitleCard key={t.id} title={t} />
          ))}
        </div>
      )}
    </div>
  );
}