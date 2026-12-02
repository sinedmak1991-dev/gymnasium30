import React, { useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Calendar, ChevronDown, ChevronUp, Newspaper } from 'lucide-react';
import type { NewsItem } from '../types/school';
import { GENTLE_EASE, Reveal } from './Reveal';
import { SafeImage } from './SafeImage';

interface NewsSectionProps {
  news: NewsItem[];
  isLoading?: boolean;
  onOpenNews: (id: number) => void;
}

const INITIAL_VISIBLE_NEWS = 3;

export const NewsSection: React.FC<NewsSectionProps> = ({
  news,
  isLoading = false,
  onOpenNews,
}) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const sectionRef = useRef<HTMLElement>(null);
  const prefersReducedMotion = useReducedMotion();

  const hasMoreNews = news.length > INITIAL_VISIBLE_NEWS;
  const visibleNews =
    isExpanded || !hasMoreNews ? news : news.slice(0, INITIAL_VISIBLE_NEWS);

  const handleToggleExpand = () => {
    if (isExpanded) {
      setIsExpanded(false);
      sectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      setIsExpanded(true);
    }
  };

  return (
    <section
      id="news"
      ref={sectionRef}
      className="py-16 sm:py-20 bg-white border-y border-slate-200/70 scroll-mt-20"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <Reveal className="mb-10">
          <span className="text-xs font-bold uppercase tracking-wider text-gold-dark">
            Життя гімназії
          </span>
          <h2 className="font-heading font-extrabold text-2xl sm:text-3xl text-forest mt-1">
            Останні новини та події
          </h2>
        </Reveal>

        {/* Стан завантаження, порожній стан або сітка новин */}
        {isLoading ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6">
            {[1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="bg-offwhite rounded-2xl border border-slate-200/80 overflow-hidden animate-pulse"
              >
                <div className="aspect-[4/3] bg-slate-200/70" />
                <div className="p-5 space-y-2.5">
                  <div className="h-3 w-24 bg-slate-200 rounded" />
                  <div className="h-5 w-4/5 bg-slate-200 rounded" />
                  <div className="h-4 w-full bg-slate-200/70 rounded" />
                  <div className="h-4 w-2/3 bg-slate-200/70 rounded" />
                </div>
              </div>
            ))}
          </div>
        ) : news.length === 0 ? (
          <Reveal className="bg-offwhite rounded-2xl border border-slate-200/90 p-10 sm:p-14 text-center">
            <div className="w-14 h-14 rounded-2xl bg-forest text-gold flex items-center justify-center mx-auto mb-4 shadow-sm">
              <Newspaper className="w-7 h-7" />
            </div>
            <p className="text-slate-700 font-medium text-base sm:text-lg max-w-xl mx-auto leading-relaxed">
              Стрічка новин готується до публікації. Актуальні події та оголошення гімназії
              з&apos;являться найближчим часом
            </p>
          </Reveal>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6 items-stretch">
            {visibleNews.map((item, index) => {
              const hasImage = Boolean(item.image && item.image.trim() !== '');
              const previewText = item.summary?.trim() || item.fullText?.trim();
              return (
                <motion.div
                  key={item.id}
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.08 }}
                  transition={{
                    duration: 0.45,
                    delay: (index % 3) * 0.07,
                    ease: GENTLE_EASE,
                  }}
                  className="h-full"
                >
                  <article
                    role="button"
                    tabIndex={0}
                    aria-label={`Відкрити новину: ${item.title}`}
                    onClick={() => onOpenNews(item.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onOpenNews(item.id);
                      }
                    }}
                    className="group w-full h-full rounded-2xl overflow-hidden bg-offwhite cursor-pointer shadow-sm hover:shadow-xl hover:-translate-y-1 hover:border-forest/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forest focus-visible:ring-offset-2 active:scale-[0.99] transition-all duration-300 border border-slate-200/80 text-left flex flex-col"
                  >
                    <div
                      className={`relative w-full aspect-[4/3] overflow-hidden border-b border-slate-200/60 flex items-center justify-center shrink-0 ${
                        hasImage ? 'bg-[#F8F9F5]' : 'bg-forest'
                      }`}
                    >
                      <SafeImage
                        src={item.image}
                        alt={item.title}
                        className={`w-full h-full ${
                          hasImage
                            ? 'object-contain group-hover:scale-105 transition-transform duration-500 ease-out'
                            : ''
                        }`}
                      />
                      <span className="absolute top-3.5 left-3.5 bg-forest/90 backdrop-blur-sm text-gold text-xs font-semibold px-3 py-1 rounded-full border border-gold/30">
                        {item.category}
                      </span>
                    </div>
                    <div className="p-5 flex-1 flex flex-col">
                      <div className="text-xs text-slate-400 font-medium flex items-center gap-1.5 mb-2">
                        <Calendar className="w-3.5 h-3.5 text-gold-dark shrink-0" />
                        <span>{item.date}</span>
                      </div>
                      <h3 className="font-heading font-bold text-base sm:text-lg text-forest leading-snug line-clamp-2 group-hover:text-emerald-700 transition-colors duration-200">
                        {item.title}
                      </h3>
                      {previewText && (
                        <p className="text-xs sm:text-sm text-slate-600 line-clamp-2 mt-1.5 leading-relaxed">
                          {previewText}
                        </p>
                      )}
                    </div>
                  </article>
                </motion.div>
              );
            })}
          </div>
        )}

        {/* Кнопка розгортання / згортання новин */}
        {!isLoading && hasMoreNews && (
          <div className="mt-8 flex justify-center">
            <button
              type="button"
              onClick={handleToggleExpand}
              aria-expanded={isExpanded}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#163A2E] hover:bg-[#1E4D3D] text-white text-sm font-semibold shadow-sm hover:shadow-md transition-all duration-300 active:scale-95 cursor-pointer"
            >
              {isExpanded ? (
                <>
                  <span>Згорнути</span>
                  <ChevronUp className="w-4 h-4 text-gold shrink-0" />
                </>
              ) : (
                <>
                  <span>Показати всі новини ({news.length})</span>
                  <ChevronDown className="w-4 h-4 text-gold shrink-0" />
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </section>
  );
};
