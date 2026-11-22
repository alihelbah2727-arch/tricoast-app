import React, { useState, useEffect } from "react";
import { useParams, Link } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { Play, Plus, Check, Star, ArrowLeft, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import TitleRow from "@/components/TitleRow";
import VideoPlayer from "@/components/VideoPlayer";

export default function TitleDetail() {
  const { id } = useParams();
  const [title, setTitle] = useState(null);
  const [related, setRelated] = useState([]);
  const [loading, setLoading] = useState(true);
  const [inList, setInList] = useState(false);
  const [listLoading, setListLoading] = useState(false);
  const [myListEntry, setMyListEntry] = useState(null);
  const [playerOpen, setPlayerOpen] = useState(false);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      base44.entities.Title.get(id),
      base44.entities.MyList.filter({ title_id: id }),
      base44.entities.Title.list("-created_date", 50),
    ]).then(([titleData, listData, allTitles]) => {
      setTitle(titleData);
      if (listData.length > 0) {
        setInList(true);
        setMyListEntry(listData[0]);
      }
      const relatedTitles = allTitles.filter(
        (t) => t.id !== id && t.genre?.some((g) => titleData.genre?.includes(g))
      );
      setRelated(relatedTitles.slice(0, 15));
    }).finally(() => setLoading(false));
  }, [id]);

  const toggleList = async () => {
    setListLoading(true);
    if (inList && myListEntry) {
      await base44.entities.MyList.delete(myListEntry.id);
      setInList(false);
      setMyListEntry(null);
    } else {
      const entry = await base44.entities.MyList.create({ title_id: id });
      setInList(true);
      setMyListEntry(entry);
    }
    setListLoading(false);
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-red-600" />
      </div>
    );
  }

  if (!title) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4">
        <p className="text-gray-400 text-lg">Titre introuvable</p>
        <Link to="/"><Button variant="outline">Retour</Button></Link>
      </div>
    );
  }

  return (
    <div className="-mt-16">
      {playerOpen && title.trailer_url && (
        <VideoPlayer url={title.trailer_url} title={title.name} onClose={() => setPlayerOpen(false)} />
      )}
      {/* Hero */}
      <div className="relative h-[60vh] sm:h-[70vh]">
        <div
          className="absolute inset-0 bg-center bg-cover"
          style={{ backgroundImage: `url(${title.backdrop_url || title.poster_url || ""})` }}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-background via-background/50 to-black/30" />
        <div className="absolute inset-0 bg-gradient-to-r from-background/70 via-transparent to-transparent" />

        <div className="relative h-full flex items-end pb-10 px-4 sm:px-8 lg:px-12 max-w-[1400px] mx-auto">
          <Link to="/" className="absolute top-20 left-4 sm:left-8 lg:left-12">
            <Button variant="ghost" size="sm" className="text-white hover:bg-white/10 gap-1">
              <ArrowLeft className="w-4 h-4" /> Retour
            </Button>
          </Link>
          <div className="max-w-2xl space-y-4">
            <h1 className="text-3xl sm:text-5xl font-bold text-white font-heading leading-tight">
              {title.name}
            </h1>
            <div className="flex flex-wrap items-center gap-3 text-sm text-gray-300">
              {title.rating && (
                <span className="flex items-center gap-1 text-yellow-400">
                  <Star className="w-4 h-4 fill-yellow-400" /> {title.rating}/10
                </span>
              )}
              {title.year && <span>{title.year}</span>}
              {title.maturity_rating && (
                <span className="border border-gray-500 px-1.5 py-0.5 text-xs">{title.maturity_rating}</span>
              )}
              {title.duration && <span>{title.duration}</span>}
              {title.type === "series" && title.seasons && (
                <span>{title.seasons} saison{title.seasons > 1 ? "s" : ""}</span>
              )}
              <span className="px-2 py-0.5 bg-red-600/20 text-red-400 rounded text-xs font-medium">
                {title.type === "movie" ? "Film" : "Série"}
              </span>
            </div>
            <div className="flex items-center gap-3 pt-1">
              {title.trailer_url && (
                <Button
                  onClick={() => setPlayerOpen(true)}
                  className="bg-white text-black hover:bg-white/90 font-semibold gap-2 px-6 h-11"
                >
                  <Play className="w-5 h-5 fill-black" /> Regarder
                </Button>
              )}
              <Button
                onClick={toggleList}
                disabled={listLoading}
                variant="outline"
                className="border-white/30 text-white hover:bg-white/10 font-semibold gap-2 px-5 h-11"
              >
                {inList ? <Check className="w-5 h-5" /> : <Plus className="w-5 h-5" />}
                {inList ? "Dans ma liste" : "Ma Liste"}
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Details */}
      <div className="max-w-[1400px] mx-auto px-4 sm:px-8 lg:px-12 py-8 space-y-8">
        <div className="grid md:grid-cols-3 gap-8">
          <div className="md:col-span-2 space-y-4">
            <p className="text-gray-300 text-base leading-relaxed">{title.description}</p>
          </div>
          <div className="space-y-3 text-sm">
            {title.cast && (
              <div>
                <span className="text-gray-500">Distribution: </span>
                <span className="text-gray-300">{title.cast}</span>
              </div>
            )}
            {title.director && (
              <div>
                <span className="text-gray-500">Réalisateur: </span>
                <span className="text-gray-300">{title.director}</span>
              </div>
            )}
            {title.genre && (
              <div>
                <span className="text-gray-500">Genres: </span>
                <span className="text-gray-300">{title.genre.join(", ")}</span>
              </div>
            )}
          </div>
        </div>

        {/* Related */}
        {related.length > 0 && (
          <div className="-mx-4 sm:-mx-8 lg:-mx-12">
            <TitleRow label="Titres similaires" titles={related} />
          </div>
        )}
      </div>
    </div>
  );
}