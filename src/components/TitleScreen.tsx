import { useState } from 'react';
import { Link2, Play, User } from 'lucide-react';
import { LangCode, getText } from '../game/i18n';
import { PlayerProfile } from '../game/types';

interface TitleScreenProps {
  profile: PlayerProfile | null;
  needsLogin: boolean;
  lang: LangCode;
  onSetLang: (lang: LangCode) => void;
  onLogin: (name: string) => void;
  onLinkTelegram?: (telegramId: string) => Promise<boolean>;
  onStart: () => void;
}

const LANG_OPTIONS: { code: LangCode; label: string }[] = [
  { code: 'tr', label: 'TR' },
  { code: 'az', label: 'AZ' },
  { code: 'en', label: 'EN' },
];

export function TitleScreen({ profile, needsLogin, lang, onSetLang, onLogin, onLinkTelegram, onStart }: TitleScreenProps) {
  const [nameInput, setNameInput] = useState('');
  const [tgIdInput, setTgIdInput] = useState('');
  const [showTgLink, setShowTgLink] = useState(false);
  const [linking, setLinking] = useState(false);
  const t = getText(lang);
  const L = (tr: string, az: string, en: string) => (lang === 'en' ? en : lang === 'az' ? az : tr);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = nameInput.trim();
    if (!cleaned) return;
    onLogin(cleaned);
  };

  const handleLinkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const digits = tgIdInput.replace(/\D/g, '');
    if (!digits || !onLinkTelegram) return;
    setLinking(true);
    try {
      const ok = await onLinkTelegram(digits);
      if (ok) {
        setTgIdInput('');
        setShowTgLink(false);
      }
    } finally {
      setLinking(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between px-6 md:px-12"
      style={{
        paddingTop: 'max(24px, calc(env(safe-area-inset-top) + 18px), calc(var(--tg-top-inset, 0px) + 14px))',
        paddingBottom: 'max(32px, calc(env(safe-area-inset-bottom) + 22px))',
      }}
    >
      <div
        className="fixed inset-0 -z-10 pointer-events-none"
        style={{
          background:
            'radial-gradient(ellipse 68% 62% at 24% 38%, rgba(4, 24, 40, 0.72) 0%, rgba(4, 24, 40, 0.22) 60%, rgba(4, 24, 40, 0) 100%)',
        }}
      />

      {/* Compact TR / AZ / EN Switcher */}
      <div
        className="fixed right-4 z-30 pointer-events-auto flex items-center gap-1 p-1 rounded-2xl border border-sky-200/24"
        style={{
          top: 'max(18px, calc(env(safe-area-inset-top) + 12px), calc(var(--tg-top-inset, 0px) + 10px))',
          background: 'linear-gradient(180deg, rgba(10, 40, 62, 0.94) 0%, rgba(5, 22, 36, 0.94) 100%)',
          boxShadow: '0 8px 20px rgba(0,0,0,0.36)',
        }}
      >
        {LANG_OPTIONS.map((opt) => (
          <button
            key={opt.code}
            type="button"
            onClick={() => onSetLang(opt.code)}
            className="min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer transition-all active:scale-[0.95]"
            style={{
              background: lang === opt.code ? 'linear-gradient(180deg, #fde047 0%, #f59e0b 100%)' : 'transparent',
              color: lang === opt.code ? '#041824' : '#d5eefc',
            }}
          >
            {opt.label}
          </button>
        ))}
      </div>

      <div className="max-w-xl mt-2 md:mt-8">
        <svg
          viewBox="0 0 460 128"
          className="w-[260px] sm:w-[360px] md:w-[420px] h-auto"
          role="img"
          aria-label="AquaDrop Online"
        >
          <g transform="translate(8, 12)">
            <path d="M22 22 L4 10 L10 22 L4 34 Z" fill="#f5b727" />
            <ellipse cx="36" cy="22" rx="18" ry="10.5" fill="#38bdf8" stroke="#041827" strokeWidth="2.5" />
            <path d="M28 13 Q36 22 28 31" stroke="#eef7fc" strokeWidth="3.5" fill="none" />
            <circle cx="45" cy="20" r="2.2" fill="#041827" />
            <circle cx="45.8" cy="19.2" r="0.8" fill="#ffffff" />
            <circle cx="62" cy="8" r="3" fill="#bae6fd" opacity="0.85" />
            <circle cx="70" cy="16" r="1.8" fill="#e0f2fe" opacity="0.7" />
          </g>
          <text
            x="6"
            y="96"
            fill="#f4fbff"
            fontFamily="Outfit, system-ui, sans-serif"
            fontWeight="800"
            fontSize="56"
            letterSpacing="-1.5"
            style={{ paintOrder: 'stroke fill', stroke: 'rgba(3, 18, 30, 0.78)', strokeWidth: '6px' }}
          >
            AquaDrop
          </text>
          <text
            x="8"
            y="120"
            fill="#fde047"
            fontFamily="Plus Jakarta Sans, system-ui, sans-serif"
            fontWeight="700"
            fontSize="14"
            letterSpacing="3.4"
          >
            ONLINE · {t.tagline}
          </text>
        </svg>

        {needsLogin ? (
          <div className="mt-5 pointer-events-auto max-w-sm space-y-2.5">
            {showTgLink && onLinkTelegram ? (
              <form
                onSubmit={handleLinkSubmit}
                className="rounded-2xl p-4 border border-sky-400/40 flex flex-col gap-3"
                style={{ backgroundColor: 'rgba(6, 26, 40, 0.94)' }}
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-sky-200">
                  <Link2 className="w-4 h-4 text-sky-300" />
                  {L('Telegram ID ile Mevcut Hesabına Bağlan', 'Telegram ID ilə Mövcud Hesabına Qoşul', 'Link Existing Account via Telegram ID')}
                </div>
                <input
                  type="text"
                  inputMode="numeric"
                  value={tgIdInput}
                  onChange={(e) => setTgIdInput(e.target.value.replace(/\D/g, ''))}
                  placeholder={L('Telegram ID (ör: 976640409)', 'Telegram ID (məs: 976640409)', 'Telegram ID (e.g. 976640409)')}
                  maxLength={20}
                  autoFocus
                  className="w-full px-3.5 py-2.5 rounded-xl text-sm font-mono-num text-white placeholder-sky-200/45 bg-white/10 border border-sky-200/25 focus:outline-none focus:border-sky-300"
                />
                <div className="flex gap-2">
                  <button
                    type="submit"
                    disabled={linking || tgIdInput.length < 4}
                    className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-display font-bold text-sm text-[#041824] bg-sky-400 hover:bg-sky-300 disabled:opacity-45 cursor-pointer"
                  >
                    <Link2 className="w-4 h-4" />
                    {linking ? L('Bağlanıyor...', 'Qoşulur...', 'Linking...') : L('Bağlan', 'Qoşul', 'Link')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowTgLink(false)}
                    className="px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-sky-200 cursor-pointer"
                  >
                    {L('Geri', 'Geri', 'Back')}
                  </button>
                </div>
                <p className="text-[11px] text-sky-200/75 leading-snug">
                  {L(
                    'Telefondaki Telegram hesabınla aynı ID\'yi gir; PC ve mobilde tek veritabanı hesabın açılır.',
                    'Telefondakı Telegram hesabınla eyni ID-ni daxil et; PC və mobildə tək hesabın açılar.',
                    'Enter your phone Telegram ID to sync the exact same account across PC and mobile.'
                  )}
                </p>
              </form>
            ) : (
              <form
                onSubmit={handleSubmit}
                className="rounded-2xl p-4 border border-sky-200/25 flex flex-col gap-3"
                style={{ backgroundColor: 'rgba(6, 26, 40, 0.92)' }}
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-sky-200">
                  <User className="w-4 h-4 text-[#f5b727]" />
                  {t.loginTitle}
                </div>
                <input
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder={t.loginPlaceholder}
                  maxLength={24}
                  autoFocus
                  className="w-full px-3.5 py-2.5 rounded-xl text-sm text-white placeholder-sky-200/45 bg-white/10 border border-sky-200/25 focus:outline-none focus:border-[#f5b727]"
                />
                <button
                  type="submit"
                  data-start="true"
                  disabled={!nameInput.trim()}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl font-display font-bold text-base text-[#062030] bg-[#f5b727] hover:bg-[#fbcc50] disabled:opacity-45 transition-all cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  {t.loginBtn}
                </button>
                {onLinkTelegram && (
                  <button
                    type="button"
                    onClick={() => setShowTgLink(true)}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-300/35 text-xs font-bold text-sky-100 cursor-pointer"
                  >
                    <Link2 className="w-3.5 h-3.5 text-sky-300" />
                    {L('Telegram ID ile Hesaba Bağlan', 'Telegram ID ilə Hesaba Qoşul', 'Link via Telegram ID')}
                  </button>
                )}
                <p className="text-[11px] text-sky-200/70 leading-snug">
                  {t.loginHint}
                </p>
              </form>
            )}
          </div>
        ) : (
          <div className="mt-6 pointer-events-auto flex flex-wrap items-center gap-3">
            <button
              type="button"
              data-start="true"
              onClick={onStart}
              className="inline-flex items-center gap-2.5 px-9 py-4 rounded-2xl font-display font-extrabold text-lg tracking-wide text-[#041824] border border-[#fef08a]/75 active:scale-[0.97] transition-all cursor-pointer whitespace-nowrap"
              style={{
                background: 'linear-gradient(180deg, #fde047 0%, #f59e0b 100%)',
                boxShadow: '0 10px 30px rgba(245,183,39,0.38), inset 0 1px 0 rgba(255,255,255,0.55)',
              }}
            >
              <Play className="w-5 h-5 fill-current" />
              {t.play}
            </button>
            {profile && (
              <div
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-sky-200/20 text-xs font-semibold text-sky-100"
                style={{ backgroundColor: 'rgba(6, 26, 40, 0.85)' }}
              >
                <User className="w-3.5 h-3.5 text-[#38bdf8]" />
                <span>{profile.name}</span>
              </div>
            )}
            {onLinkTelegram && !profile?.id.startsWith('tg_') && (
              <button
                type="button"
                onClick={() => setShowTgLink((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-500/20 hover:bg-sky-500/35 border border-sky-300/40 text-xs font-bold text-sky-100 cursor-pointer"
              >
                <Link2 className="w-3.5 h-3.5 text-sky-300" />
                {L('TG Bağla', 'TG Qoş', 'Link TG')}
              </button>
            )}
            {showTgLink && onLinkTelegram && !profile?.id.startsWith('tg_') && (
              <form
                onSubmit={handleLinkSubmit}
                className="w-full max-w-xs flex items-center gap-1.5 rounded-xl p-2 bg-[#061a28]/95 border border-sky-300/35"
              >
                <input
                  type="text"
                  inputMode="numeric"
                  value={tgIdInput}
                  onChange={(e) => setTgIdInput(e.target.value.replace(/\D/g, ''))}
                  placeholder="Telegram ID"
                  maxLength={20}
                  className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-white/10 border border-sky-200/20 text-xs font-mono-num text-white placeholder-sky-200/45 focus:outline-none focus:border-sky-300"
                />
                <button
                  type="submit"
                  disabled={linking || tgIdInput.length < 4}
                  className="px-3 py-1.5 rounded-lg bg-sky-400 text-[#041824] text-xs font-bold disabled:opacity-45 cursor-pointer shrink-0"
                >
                  {linking ? '...' : L('Bağla', 'Qoş', 'Link')}
                </button>
              </form>
            )}
          </div>
        )}
      </div>

      <div
        className="fixed inset-x-0 bottom-0 h-20 -z-10 pointer-events-none"
        style={{
          background:
            'linear-gradient(to top, rgba(4, 24, 40, 0.56) 0%, rgba(4, 24, 40, 0) 100%)',
        }}
      />

      <div className="text-xs sm:text-sm font-medium text-[#e6f7ff] hud-text-shadow flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <span>{t.hintFeed}</span>
        <span aria-hidden="true">·</span>
        <span>{t.hintZoom}</span>
        <span aria-hidden="true">·</span>
        <span>{t.hintEgg}</span>
        <span aria-hidden="true">·</span>
        <span>{t.hintTrash}</span>
      </div>
    </div>
  );
}
