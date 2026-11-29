import { Check, Copy, RotateCcw, Sparkles } from 'lucide-react';
import { buildCompletePromptTemplate } from '../../constants/auraDefaults';

export type PromptViewMode = 'system' | 'complete';

interface PromptEditorCardProps {
  draft: string;
  viewMode: PromptViewMode;
  copied: boolean;
  savedToast: boolean;
  isDirty: boolean;
  isRefining: boolean;
  isRunningSuite: boolean;
  onDraftChange: (value: string) => void;
  onViewModeChange: (mode: PromptViewMode) => void;
  onCopy: () => void;
  onReset: () => void;
  onRefine: () => void;
  onApply: () => void;
}

export function PromptEditorCard({
  draft,
  viewMode,
  copied,
  savedToast,
  isDirty,
  isRefining,
  isRunningSuite,
  onDraftChange,
  onViewModeChange,
  onCopy,
  onReset,
  onRefine,
  onApply,
}: PromptEditorCardProps) {
  const displayedPromptText =
    viewMode === 'system' ? draft : buildCompletePromptTemplate(draft);

  return (
    <div className="lg:col-span-7 aura-card overflow-hidden">
      <div className="px-5 sm:px-6 py-4 border-b border-slate-200/75 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
            Challenge 6 Prompt Workbench
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Edit your System Prompt or copy the Complete Prompt with live API variables.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div
            role="group"
            aria-label="Prompt export view"
            className="inline-flex items-center p-1 bg-slate-100/90 dark:bg-[#0B0F18] border border-slate-200/75 dark:border-white/[0.08] rounded-xl"
          >
            <button
              type="button"
              aria-pressed={viewMode === 'system'}
              onClick={() => onViewModeChange('system')}
              className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                viewMode === 'system'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              System Prompt
            </button>
            <button
              type="button"
              aria-pressed={viewMode === 'complete'}
              onClick={() => onViewModeChange('complete')}
              className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap ${
                viewMode === 'complete'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Complete Template
            </button>
          </div>

          <button
            type="button"
            aria-live="polite"
            onClick={onCopy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-[#0B0F18] border border-slate-200/80 dark:border-white/[0.08] hover:bg-slate-100 dark:hover:bg-white/[0.06] rounded-xl transition-colors cursor-pointer whitespace-nowrap"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
            ) : (
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{copied ? 'Copied' : viewMode === 'system' ? 'Copy System' : 'Copy Complete'}</span>
          </button>
        </div>
      </div>

      <div className="p-5 sm:p-6 space-y-3">
        <label htmlFor="system-prompt-editor" className="sr-only">
          Aura Prompt Editor
        </label>
        <textarea
          id="system-prompt-editor"
          value={displayedPromptText}
          readOnly={viewMode === 'complete'}
          onChange={(e) => {
            if (viewMode === 'system') onDraftChange(e.target.value);
          }}
          rows={20}
          className={`w-full p-4 font-mono text-xs leading-relaxed border border-slate-200/80 dark:border-white/[0.08] rounded-xl text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-600 resize-y ${
            viewMode === 'complete'
              ? 'bg-slate-100/70 dark:bg-[#090C13]'
              : 'bg-slate-50/90 dark:bg-[#0B0F18]'
          }`}
        />

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-[#0B0F18] border border-slate-200/80 dark:border-white/[0.08] hover:bg-slate-100 dark:hover:bg-white/[0.06] rounded-xl transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset Default</span>
            </button>
            <button
              type="button"
              onClick={onRefine}
              disabled={isRefining || isRunningSuite}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-800 dark:text-sky-300 bg-sky-50 dark:bg-sky-500/10 border border-sky-200/80 dark:border-sky-500/20 hover:bg-sky-100 dark:hover:bg-sky-500/20 disabled:opacity-50 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isRefining ? 'Refining...' : 'Refine Prompt with Gemini'}</span>
            </button>
          </div>

          <button
            type="button"
            aria-live="polite"
            onClick={onApply}
            disabled={!isDirty && !savedToast}
            className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 disabled:opacity-50 rounded-xl transition-colors cursor-pointer whitespace-nowrap shadow-xs"
          >
            {savedToast ? 'Applied to Live Monitor' : 'Apply to Live Monitor'}
          </button>
        </div>
      </div>
    </div>
  );
}
