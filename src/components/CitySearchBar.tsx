import { MapPin, Search, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { CitySearchResult } from '../types/aqi';

interface CitySearchBarProps {
  selectedCity: string;
  onSelectCity: (city: CitySearchResult) => void;
}

const QUICK_CITIES: CitySearchResult[] = [
  { name: 'Delhi', country: 'India', admin1: 'NCR', latitude: 28.6139, longitude: 77.209, isPreset: true },
  { name: 'Mumbai', country: 'India', admin1: 'Maharashtra', latitude: 19.076, longitude: 72.8777, isPreset: true },
  { name: 'Lucknow', country: 'India', admin1: 'Uttar Pradesh', latitude: 26.8467, longitude: 80.9462, isPreset: true },
  { name: 'Noida', country: 'India', admin1: 'Uttar Pradesh', latitude: 28.5355, longitude: 77.391, isPreset: true },
  { name: 'Bengaluru', country: 'India', admin1: 'Karnataka', latitude: 12.9716, longitude: 77.5946, isPreset: true },
];

export function CitySearchBar({ selectedCity, onSelectCity }: CitySearchBarProps) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<CitySearchResult[]>(QUICK_CITIES);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults(QUICK_CITIES);
      setSearchError(null);
      return;
    }

    const timer = setTimeout(async () => {
      setLoading(true);
      setSearchError(null);
      try {
        const res = await fetch(`/api/cities/search?q=${encodeURIComponent(trimmed)}`);
        if (!res.ok) {
          throw new Error('Search service unavailable');
        }
        const data = (await res.json()) as { results: CitySearchResult[] };
        setResults(data.results);
      } catch (err) {
        setSearchError((err as Error).message || 'City lookup failed');
      } finally {
        setLoading(false);
      }
    }, 240);

    return () => clearTimeout(timer);
  }, [query]);

  return (
    <div ref={containerRef} className="relative w-32 min-[420px]:w-44 sm:w-60">
      <div className="relative flex items-center">
        <Search
          className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[#5E5E75] dark:text-[#A1A1B5]"
          aria-hidden="true"
        />
        <input
          type="text"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && results.length > 0) {
              e.preventDefault();
              onSelectCity(results[0]);
              setQuery('');
              setOpen(false);
            }
          }}
          placeholder={`Search city (${selectedCity})...`}
          aria-label="Search city for air quality data"
          className="h-9 w-full rounded-lg border border-[#E2DFF0] bg-white pl-8.5 pr-7 text-xs font-medium text-[#181826] placeholder:text-[#5E5E75] transition-colors focus:border-[#8B5CF6] focus:outline-none dark:border-[#303044] dark:bg-[#191927] dark:text-[#F5F3FF] dark:placeholder:text-[#A1A1B5] dark:focus:border-[#8B5CF6]"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setResults(QUICK_CITIES);
              setSearchError(null);
            }}
            aria-label="Clear search query"
            className="absolute right-2 rounded p-0.5 text-[#5E5E75] hover:text-[#181826] dark:text-[#A1A1B5] dark:hover:text-[#F5F3FF]"
          >
            <X className="h-3 w-3" />
          </button>
        )}
      </div>

      {open && (
        <div className="absolute right-0 z-50 mt-2 w-72 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-[#E2DFF0] bg-white shadow-[0_18px_40px_rgba(16,16,25,0.22)] dark:border-[#303044] dark:bg-[#191927]">
          <div className="border-b border-[#E2DFF0] px-3.5 py-2 text-[11px] font-semibold text-[#5E5E75] dark:border-[#303044] dark:text-[#A1A1B5]">
            {loading
              ? 'Searching stations...'
              : searchError
                ? searchError
                : query.trim()
                  ? 'Matching Cities'
                  : 'Quick Switch City'}
          </div>
          <ul className="max-h-60 divide-y divide-[#F0EEF9] overflow-y-auto dark:divide-[#303044]/60">
            {results.length === 0 ? (
              <li className="px-3.5 py-3 text-xs text-[#5E5E75] dark:text-[#A1A1B5]">
                No matching cities found.
              </li>
            ) : (
              results.map((city) => (
                <li key={`${city.name}-${city.latitude}-${city.longitude}`}>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectCity(city);
                      setQuery('');
                      setOpen(false);
                    }}
                    className="flex w-full items-center justify-between px-3.5 py-2.5 text-left transition-colors hover:bg-[#F7F7FC] dark:hover:bg-[#202033]"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <MapPin
                        className="h-3.5 w-3.5 shrink-0 text-[#7C3AED] dark:text-[#A78BFA]"
                        aria-hidden="true"
                      />
                      <div className="truncate">
                        <span className="text-xs font-semibold text-[#181826] dark:text-[#F5F3FF]">
                          {city.name}
                        </span>
                        <span className="ml-1.5 text-[11px] text-[#5E5E75] dark:text-[#A1A1B5]">
                          {[city.admin1, city.country].filter(Boolean).join(', ')}
                        </span>
                      </div>
                    </div>
                    <span className="ml-2 shrink-0 font-mono text-[10px] text-[#5E5E75] tabular-nums dark:text-[#A1A1B5]">
                      {city.latitude.toFixed(1)}, {city.longitude.toFixed(1)}
                    </span>
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
