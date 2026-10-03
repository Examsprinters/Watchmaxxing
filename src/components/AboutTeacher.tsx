import React from 'react';
import { 
  GraduationCap, 
  CheckCircle2, 
  Send, 
  Award, 
  Tv, 
  Mic, 
  MessageSquare,
  Globe2,
  Volume2
} from 'lucide-react';

interface AboutTeacherProps {
  onScrollToBooking?: () => void;
  onScrollToCatalog?: () => void;
}

export const AboutTeacher: React.FC<AboutTeacherProps> = ({
  onScrollToBooking,
  onScrollToCatalog
}) => {
  return (
    <section className="relative w-full mb-12 sm:mb-16">
      {/* Background glow effects */}
      <div className="absolute -top-10 left-1/4 w-96 h-96 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute top-20 right-10 w-80 h-80 bg-sky-500/10 rounded-full blur-3xl pointer-events-none" />

      {/* Main Glass Container */}
      <div className="relative rounded-3xl backdrop-blur-2xl bg-gradient-to-b from-white/[0.06] to-white/[0.02] border border-white/[0.1] p-6 sm:p-8 lg:p-10 shadow-[0_20px_50px_rgba(0,0,0,0.5)] overflow-hidden">
        
        {/* Subtle decorative grid/shimmer */}
        <div className="absolute top-0 right-0 w-72 h-72 bg-gradient-to-bl from-amber-400/[0.08] to-transparent pointer-events-none rounded-bl-full" />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          
          {/* Teacher Photo & Floating Badges (5 cols) */}
          <div className="lg:col-span-5 flex flex-col items-center">
            <div className="relative group">
              {/* Animated aura ring */}
              <div className="absolute -inset-1.5 bg-gradient-to-r from-amber-500 via-sky-500 to-amber-500 rounded-3xl blur-md opacity-40 group-hover:opacity-70 transition duration-700 animate-pulse" />
              
              {/* Photo Frame */}
              <div className="relative w-64 sm:w-72 md:w-80 aspect-[4/5] rounded-3xl overflow-hidden border-2 border-white/20 bg-stone-900 shadow-2xl">
                <img
                  src="https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=800&auto=format&fit=crop&q=80"
                  alt="Илья Ленских — преподаватель английского языка"
                  className="w-full h-full object-cover object-top filter contrast-105 group-hover:scale-105 transition-transform duration-700 ease-out"
                  onError={(e) => {
                    // Fallback to stylized teacher avatar placeholder
                    const target = e.currentTarget;
                    if (!target.dataset.triedFallback) {
                      target.dataset.triedFallback = 'true';
                      target.src = 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=800&auto=format&fit=crop&q=80';
                    }
                  }}
                />

                {/* Gradient vignette overlay */}
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />

                {/* Bottom photo badge */}
                <div className="absolute bottom-4 left-4 right-4 p-3 rounded-2xl bg-black/60 backdrop-blur-md border border-white/10 text-center">
                  <div className="text-white font-bold text-sm sm:text-base flex items-center justify-center gap-1.5">
                    <span>Илья Ленских</span>
                    <span className="inline-block w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  </div>
                  <div className="text-amber-300 text-xs font-medium">
                    English Teacher & Founder
                  </div>
                </div>
              </div>

              {/* Floating Stat 1 */}
              <div className="absolute -bottom-4 -left-3 sm:-left-6 px-3.5 py-2 rounded-2xl bg-stone-900/90 backdrop-blur-xl border border-amber-400/30 shadow-xl flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0">
                  <Award className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-bold text-white">8+ лет</div>
                  <div className="text-[10px] text-stone-400">опыта преподавания</div>
                </div>
              </div>

              {/* Floating Stat 2 */}
              <div className="absolute -top-3 -right-3 sm:-right-4 px-3.5 py-2 rounded-2xl bg-stone-900/90 backdrop-blur-xl border border-sky-400/30 shadow-xl flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-sky-500/20 text-sky-400 flex items-center justify-center shrink-0">
                  <Globe2 className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-bold text-white">300+</div>
                  <div className="text-[10px] text-stone-400">студентов по миру</div>
                </div>
              </div>
            </div>
          </div>

          {/* Teacher Bio & Description (7 cols) */}
          <div className="lg:col-span-7 flex flex-col justify-center">
            
            {/* Tagline Badge */}
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-amber-500/10 border border-amber-400/30 text-amber-300 text-xs font-medium w-fit mb-4">
              <GraduationCap className="w-3.5 h-3.5 text-amber-400" />
              <span>Обо мне & авторская методика</span>
            </div>

            {/* Title */}
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-white tracking-tight leading-tight mb-4">
              Учу понимать живую речь и говорить свободно, без страха и зубрежки
            </h1>

            {/* Description paragraph */}
            <p className="text-sm sm:text-base text-stone-300 leading-relaxed mb-6">
              Привет! Меня зовут Илья. Большинство людей учат английский годами по сухим правилам, но при встрече с реальными носителями или просмотром фильма в оригинале слышат лишь «кашу из звуков».
            </p>
            <p className="text-sm sm:text-base text-stone-300 leading-relaxed mb-6">
              Мой подход построен на глубокой тренировке слуха через фильмы, сериалы и реальную речь (<span className="text-amber-300 font-medium">Connected Speech</span>), разборе современного сленга и 80% разговорной практики с первого же занятия.
            </p>

            {/* Key 3 pillars */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 mb-8">
              <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/[0.08] hover:border-amber-400/30 transition-colors">
                <div className="w-7 h-7 rounded-lg bg-amber-400/10 text-amber-400 flex items-center justify-center mb-2">
                  <Volume2 className="w-4 h-4" />
                </div>
                <h4 className="text-xs font-bold text-white mb-1">Слух без каши</h4>
                <p className="text-[11px] text-stone-400 leading-snug">
                  Учимся слышать связки, редукции и акценты на слух.
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/[0.08] hover:border-sky-400/30 transition-colors">
                <div className="w-7 h-7 rounded-lg bg-sky-400/10 text-sky-400 flex items-center justify-center mb-2">
                  <Mic className="w-4 h-4" />
                </div>
                <h4 className="text-xs font-bold text-white mb-1">Разговорная речь</h4>
                <p className="text-[11px] text-stone-400 leading-snug">
                  Снятие языкового барьера и естественная интонация.
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/[0.08] hover:border-emerald-400/30 transition-colors">
                <div className="w-7 h-7 rounded-lg bg-emerald-400/10 text-emerald-400 flex items-center justify-center mb-2">
                  <Tv className="w-4 h-4" />
                </div>
                <h4 className="text-xs font-bold text-white mb-1">Кино & Контекст</h4>
                <p className="text-[11px] text-stone-400 leading-snug">
                  Живые фразы и идиомы вместо искусственных топиков.
                </p>
              </div>
            </div>

            {/* Action buttons */}
            <div className="flex flex-wrap items-center gap-3 sm:gap-4">
              <a
                href="https://t.me/ilialenskikh"
                target="_blank"
                rel="noopener noreferrer"
                className="px-5 py-3 rounded-2xl bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-400 hover:to-blue-500 text-white font-semibold text-xs sm:text-sm flex items-center gap-2 shadow-[0_10px_25px_rgba(14,165,233,0.3)] hover:scale-[1.02] transition-all duration-300"
              >
                <Send className="w-4 h-4" />
                <span>Написать в Telegram @ilialenskikh</span>
              </a>

              {onScrollToBooking && (
                <button
                  type="button"
                  onClick={onScrollToBooking}
                  className="px-5 py-3 rounded-2xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.12] text-stone-200 font-semibold text-xs sm:text-sm transition-all duration-300 cursor-pointer"
                >
                  Форматы и запись на уроки
                </button>
              )}

              {onScrollToCatalog && (
                <button
                  type="button"
                  onClick={onScrollToCatalog}
                  className="px-4 py-3 rounded-2xl text-stone-400 hover:text-amber-300 text-xs sm:text-sm font-medium transition-colors cursor-pointer flex items-center gap-1.5"
                >
                  <span>Перейти к тренажеру</span>
                  <span>↓</span>
                </button>
              )}
            </div>

          </div>

        </div>

      </div>
    </section>
  );
};
