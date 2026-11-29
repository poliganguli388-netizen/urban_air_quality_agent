/// <reference types="google.maps" />
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import { Loader2, Search } from 'lucide-react';
import { triggerQuotaBannerIfNeeded } from './mapHelpers';

interface DestinationAutocompleteProps {
  center: { lat: number; lng: number };
  onPickDestination: (dest: { lat: number; lng: number; name: string }) => void;
}

export function DestinationAutocomplete({
  center,
  onPickDestination,
}: DestinationAutocompleteProps) {
  const listboxId = useId();
  const placesLib = useMapsLibrary('places');
  const [input, setInput] = useState('');
  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);

  useEffect(() => {
    if (!placesLib || input.trim().length < 2) {
      setSuggestions([]);
      setActiveIndex(-1);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        if (!sessionTokenRef.current) {
          sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
        }
        setIsLoading(true);
        const res = await placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: input.trim(),
          sessionToken: sessionTokenRef.current,
          locationBias: {
            center,
            radius: 25000,
          },
        });
        setSuggestions(res.suggestions ?? []);
        setActiveIndex(-1);
      } catch (err) {
        triggerQuotaBannerIfNeeded(err);
        setSuggestions([]);
      } finally {
        setIsLoading(false);
      }
    }, 280);

    return () => clearTimeout(timer);
  }, [placesLib, input, center.lat, center.lng]);

  const handleSelectSuggestion = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      if (!placesLib || !suggestion.placePrediction) return;
      try {
        const place = suggestion.placePrediction.toPlace();
        await place.fetchFields({
          fields: ['displayName', 'formattedAddress', 'location'],
        });
        sessionTokenRef.current = null;
        setSuggestions([]);
        setActiveIndex(-1);
        if (place.location) {
          setInput(place.displayName || suggestion.placePrediction.text.text);
          onPickDestination({
            lat: place.location.lat(),
            lng: place.location.lng(),
            name: place.displayName || place.formattedAddress || 'Selected Destination',
          });
        }
      } catch (err) {
        triggerQuotaBannerIfNeeded(err);
      }
    },
    [placesLib, onPickDestination]
  );

  const handleInput = (e: FormEvent<HTMLInputElement>) => {
    setInput((e.target as HTMLInputElement).value);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (suggestions.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
    } else if (e.key === 'Enter' && activeIndex >= 0 && suggestions[activeIndex]) {
      e.preventDefault();
      void handleSelectSuggestion(suggestions[activeIndex]);
    } else if (e.key === 'Escape') {
      setSuggestions([]);
      setActiveIndex(-1);
    }
  };

  const isOpen = isLoading || suggestions.length > 0;

  return (
    <div className="relative">
      <Search
        aria-hidden="true"
        className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
      />
      <input
        type="text"
        role="combobox"
        aria-label="Search route destination"
        aria-expanded={isOpen}
        aria-controls={isOpen ? listboxId : undefined}
        aria-autocomplete="list"
        aria-activedescendant={
          activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined
        }
        value={input}
        onInput={handleInput}
        onKeyDown={handleKeyDown}
        placeholder="Search route destination (Places New)..."
        className="w-full h-9 pl-9 pr-3 text-xs bg-slate-50/90 dark:bg-[#0B0F18] border border-slate-200/80 dark:border-white/[0.08] rounded-xl text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-600"
      />
      {isOpen && (
        <div className="absolute left-0 right-0 top-10 z-30 bg-white dark:bg-[#121723] border border-slate-200/80 dark:border-white/[0.08] rounded-xl shadow-xl overflow-hidden">
          {isLoading ? (
            <div
              role="status"
              aria-live="polite"
              className="px-3 py-2 text-xs text-slate-500 flex items-center gap-2"
            >
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              Fetching place suggestions...
            </div>
          ) : (
            <ul
              id={listboxId}
              role="listbox"
              aria-label="Destination suggestions"
              className="divide-y divide-slate-100 dark:divide-slate-800 max-h-52 overflow-y-auto"
            >
              {suggestions.map((s, idx) => (
                <li
                  key={idx}
                  id={`${listboxId}-opt-${idx}`}
                  role="option"
                  aria-selected={activeIndex === idx}
                >
                  <button
                    type="button"
                    onClick={() => void handleSelectSuggestion(s)}
                    className={`w-full text-left px-3 py-2 text-xs text-slate-800 dark:text-slate-200 cursor-pointer ${
                      activeIndex === idx
                        ? 'bg-sky-50 dark:bg-sky-500/15'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {s.placePrediction?.text.text}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
