import React, { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Search, Menu, X, Film, Heart, User, Crown } from "lucide-react";
import { base44 } from "@/api/base44Client";

export default function Navbar() {
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [user, setUser] = useState(null);
  const [scrolled, setScrolled] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    base44.auth.me().then(setUser).catch(() => {});
    const onScroll = () => setScrolled(window.scrollY > 50);
    window.addEventListener("scroll", onScroll);
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const handleSearch = (e) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      navigate(`/browse?search=${encodeURIComponent(searchQuery.trim())}`);
      setSearchOpen(false);
      setSearchQuery("");
    }
  };

  return (
    <nav className={`fixed top-0 left-0 right-0 z-50 transition-all duration-300 ${scrolled ? "bg-black/95 backdrop-blur-md" : "bg-gradient-to-b from-black/90 to-transparent"}`}>
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          {/* Logo */}
          <Link to="/" className="flex items-center gap-2 flex-shrink-0">
            <Film className="w-8 h-8 text-red-600" />
            <span className="text-xl font-bold font-heading text-white tracking-tight">CinéStream</span>
          </Link>

          {/* Desktop Nav */}
          <div className="hidden md:flex items-center gap-6">
            <Link to="/" className="text-sm text-gray-300 hover:text-white transition-colors">Accueil</Link>
            <Link to="/browse?type=movie" className="text-sm text-gray-300 hover:text-white transition-colors">Films</Link>
            <Link to="/browse?type=series" className="text-sm text-gray-300 hover:text-white transition-colors">Séries</Link>
            <Link to="/favorites" className="text-sm text-gray-300 hover:text-white transition-colors">Favoris</Link>
            <Link to="/subscribe" className="text-sm text-yellow-400 hover:text-yellow-300 transition-colors flex items-center gap-1">
              <Crown className="w-3.5 h-3.5" /> Premium
            </Link>
          </div>

          {/* Right side */}
          <div className="flex items-center gap-3">
            {searchOpen ? (
              <form onSubmit={handleSearch} className="flex items-center bg-black/80 border border-white/30 rounded">
                <input
                  autoFocus
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Rechercher..."
                  className="bg-transparent text-white text-sm px-3 py-1.5 w-40 sm:w-56 outline-none placeholder:text-gray-400"
                />
                <button type="button" onClick={() => { setSearchOpen(false); setSearchQuery(""); }} className="px-2 text-gray-400 hover:text-white">
                  <X className="w-4 h-4" />
                </button>
              </form>
            ) : (
              <button onClick={() => setSearchOpen(true)} className="text-gray-300 hover:text-white transition-colors">
                <Search className="w-5 h-5" />
              </button>
            )}

            <Link to="/favorites" className="hidden md:block text-gray-300 hover:text-white transition-colors">
              <Heart className="w-5 h-5" />
            </Link>

            <Link to="/profile" className="flex items-center justify-center w-8 h-8 rounded-full overflow-hidden bg-red-600/20 border border-red-600/40 hover:border-red-500 transition-colors">
              {user?.avatar_url ? (
                <img src={user.avatar_url} alt="avatar" className="w-full h-full object-cover" />
              ) : (
                <User className="w-4 h-4 text-red-400" />
              )}
            </Link>

            <button onClick={() => setMobileMenuOpen(!mobileMenuOpen)} className="md:hidden text-gray-300 hover:text-white">
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile menu */}
      {mobileMenuOpen && (
        <div className="md:hidden bg-black/95 backdrop-blur-md border-t border-white/10 px-4 py-4 space-y-3">
          <Link to="/" onClick={() => setMobileMenuOpen(false)} className="block text-sm text-gray-300 hover:text-white">Accueil</Link>
          <Link to="/browse?type=movie" onClick={() => setMobileMenuOpen(false)} className="block text-sm text-gray-300 hover:text-white">Films</Link>
          <Link to="/browse?type=series" onClick={() => setMobileMenuOpen(false)} className="block text-sm text-gray-300 hover:text-white">Séries</Link>
          <Link to="/favorites" onClick={() => setMobileMenuOpen(false)} className="block text-sm text-gray-300 hover:text-white">Favoris</Link>
          <Link to="/subscribe" onClick={() => setMobileMenuOpen(false)} className="block text-sm text-yellow-400 hover:text-yellow-300 flex items-center gap-1"><Crown className="w-3.5 h-3.5" /> Premium</Link>
          <Link to="/profile" onClick={() => setMobileMenuOpen(false)} className="block text-sm text-gray-300 hover:text-white">Mon Profil</Link>
        </div>
      )}
    </nav>
  );
}