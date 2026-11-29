const AQI_BANDS = [
  {
    range: '0 – 50',
    category: 'Good',
    colorClass: 'text-emerald-700 dark:text-emerald-400',
    dotClass: 'bg-emerald-600',
    generalAdvice: 'Normal outdoor activities and natural cross-ventilation permitted.',
    sensitiveAdvice: 'No special restrictions required for sensitive groups.',
  },
  {
    range: '51 – 100',
    category: 'Moderate',
    colorClass: 'text-amber-700 dark:text-amber-400',
    dotClass: 'bg-amber-500',
    generalAdvice: 'Acceptable air quality for most; monitor pollutant trends if training.',
    sensitiveAdvice: 'Unusually sensitive individuals should limit prolonged vigorous exertion.',
  },
  {
    range: '101 – 150',
    category: 'Unhealthy for Sensitive Groups',
    colorClass: 'text-orange-700 dark:text-orange-400',
    dotClass: 'bg-orange-600',
    generalAdvice: 'Reduce prolonged high-intensity outdoor effort during peak hours.',
    sensitiveAdvice: 'Children, seniors, and asthma patients reduce outdoor exertion and take frequent breaks.',
  },
  {
    range: '151 – 200',
    category: 'Unhealthy',
    colorClass: 'text-rose-700 dark:text-rose-400',
    dotClass: 'bg-rose-600',
    generalAdvice: 'General public should shorten outdoor workouts and move cardio indoors.',
    sensitiveAdvice: 'Sensitive groups avoid outdoor exertion; keep windows closed and run HEPA filtration.',
  },
  {
    range: '201 – 300',
    category: 'Very Unhealthy',
    colorClass: 'text-fuchsia-700 dark:text-fuchsia-400',
    dotClass: 'bg-fuchsia-600',
    generalAdvice: 'Avoid all prolonged outdoor exertion; wear fit-tested N95/FFP2 masks for essential trips.',
    sensitiveAdvice: 'Remain indoors with continuous HEPA filtration and recirculated HVAC.',
  },
  {
    range: '301+',
    category: 'Hazardous',
    colorClass: 'text-red-800 dark:text-red-400',
    dotClass: 'bg-red-700',
    generalAdvice: 'Emergency conditions: stay indoors, seal window/door drafts, run purifiers on high.',
    sensitiveAdvice: 'Strict indoor sheltering; seek medical care immediately if acute breathing distress occurs.',
  },
];

const POLLUTANT_MATRIX = [
  {
    symbol: 'PM2.5',
    name: 'Fine Particulate Matter (≤ 2.5 µm)',
    sources: 'Wildfire smoke, diesel exhaust, residential wood/coal burning, secondary sulfates',
    mechanism: 'Penetrates deep into lung alveoli and enters systemic circulation.',
    countermeasures: 'Fitted N95 / KN95 / FFP2 respirator outdoors (cloth masks ineffective); indoor HEPA H13 filtration and wet mopping.',
  },
  {
    symbol: 'PM10',
    name: 'Coarse Particulate Matter (≤ 10 µm)',
    sources: 'Windblown dust, construction sites, road abrasion, agricultural tilling',
    mechanism: 'Deposits in upper airways, triggering coughing, wheezing, and mucosal irritation.',
    countermeasures: 'N95/FFP2 masks in dusty winds; damp-dusting indoors instead of dry sweeping.',
  },
  {
    symbol: 'O₃',
    name: 'Ground-Level Ozone',
    sources: 'Photochemical reaction of NOx + VOCs under strong sunlight and heat',
    mechanism: 'Oxidizes airway lining, reducing lung function and triggering asthma flares.',
    countermeasures: 'Schedule outdoor exercise early morning or after sunset; N95 masks do NOT filter gaseous ozone—shift indoors during 12:00–17:00 peaks.',
  },
  {
    symbol: 'NO₂ / CO',
    name: 'Nitrogen Dioxide & Carbon Monoxide',
    sources: 'Motor vehicle exhaust, idling traffic, gas appliances, industrial boilers',
    mechanism: 'Inflames bronchial airways (NO₂) and impairs oxygen transport (CO).',
    countermeasures: 'Route commutes through side streets/parks away from arterial highways; use kitchen range hoods vented outdoors.',
  },
];

export function EpaReferenceView() {
  return (
    <div className="space-y-6">
      {/* EPA AQI Thresholds Table */}
      <section className="aura-card overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200/75 dark:border-white/[0.08]">
          <h1 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
            US EPA Air Quality Index Calibration
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Standardized risk tiers governing Aura’s outdoor, indoor, and demographic advisories.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <caption className="sr-only">
              US EPA Air Quality Index categories and protective health guidance
            </caption>
            <thead>
              <tr className="border-b border-slate-200/75 dark:border-white/[0.08] bg-slate-50/90 dark:bg-[#0B0F18] text-[11px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th scope="col" className="py-3 px-5">AQI Range</th>
                <th scope="col" className="py-3 px-5">Category</th>
                <th scope="col" className="py-3 px-5">General Population</th>
                <th scope="col" className="py-3 px-5">Sensitive Groups</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-white/[0.06] text-xs">
              {AQI_BANDS.map((band) => (
                <tr key={band.range} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.03]">
                  <td className="py-3.5 px-5 font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {band.range}
                  </td>
                  <td className="py-3.5 px-5 whitespace-nowrap">
                    <span className={`font-semibold ${band.colorClass}`}>{band.category}</span>
                  </td>
                  <td className="py-3.5 px-5 text-slate-700 dark:text-slate-300 leading-relaxed">
                    {band.generalAdvice}
                  </td>
                  <td className="py-3.5 px-5 text-slate-700 dark:text-slate-300 leading-relaxed">
                    {band.sensitiveAdvice}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Pollutant Mechanism & Mitigation Matrix */}
      <section className="aura-card overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200/75 dark:border-white/[0.08]">
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
            Pollutant-Specific Mechanisms & Countermeasures
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Why Aura recommends different interventions for particles (PM2.5/PM10) vs. reactive gases (O₃, NO₂).
          </p>
        </div>

        <div className="divide-y divide-slate-200/70 dark:divide-white/[0.06]">
          {POLLUTANT_MATRIX.map((item) => (
            <div key={item.symbol} className="p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-3">
                <span className="font-mono text-base font-bold text-sky-700 dark:text-sky-400 block">
                  {item.symbol}
                </span>
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5 block">
                  {item.name}
                </span>
              </div>
              <div className="lg:col-span-3 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                <span className="font-semibold text-slate-900 dark:text-slate-200 block mb-0.5">
                  Primary Sources
                </span>
                {item.sources}
              </div>
              <div className="lg:col-span-3 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                <span className="font-semibold text-slate-900 dark:text-slate-200 block mb-0.5">
                  Physiological Impact
                </span>
                {item.mechanism}
              </div>
              <div className="lg:col-span-3 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                <span className="font-semibold text-slate-900 dark:text-slate-100 block mb-0.5">
                  Science-Backed Action
                </span>
                {item.countermeasures}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
