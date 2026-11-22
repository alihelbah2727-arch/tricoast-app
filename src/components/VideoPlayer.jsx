import React, { useState } from "react";
import { X } from "lucide-react";

function getYouTubeEmbedUrl(url) {
  if (!url) return null;
  // Already an embed URL
  if (url.includes("youtube.com/embed/")) return url;
  // youtu.be short link
  const shortMatch = url.match(/youtu\.be\/([a-zA-Z0-9_-]{11})/);
  if (shortMatch) return `https://www.youtube.com/embed/${shortMatch[1]}?autoplay=1`;
  // Full youtube.com/watch?v=
  const longMatch = url.match(/[?&]v=([a-zA-Z0-9_-]{11})/);
  if (longMatch) return `https://www.youtube.com/embed/${longMatch[1]}?autoplay=1`;
  // Direct video file
  return url;
}

export default function VideoPlayer({ url, title, onClose }) {
  const embedUrl = getYouTubeEmbedUrl(url);
  const isYouTube = embedUrl && embedUrl.includes("youtube.com/embed");

  return (
    <div className="fixed inset-0 z-50 bg-black flex flex-col items-center justify-center">
      {/* Close button */}
      <div className="absolute top-4 right-4 z-10">
        <button
          onClick={onClose}
          className="text-white bg-black/60 hover:bg-black/90 rounded-full p-2 transition-colors"
        >
          <X className="w-6 h-6" />
        </button>
      </div>
      {/* Title */}
      <div className="absolute top-4 left-4 z-10">
        <span className="text-white font-semibold text-lg drop-shadow">{title}</span>
      </div>

      <div className="w-full max-w-5xl aspect-video px-4">
        {isYouTube ? (
          <iframe
            src={embedUrl}
            title={title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            className="w-full h-full rounded-lg shadow-2xl"
          />
        ) : (
          <video
            src={url}
            controls
            autoPlay
            className="w-full h-full rounded-lg shadow-2xl bg-black"
          />
        )}
      </div>
    </div>
  );
}