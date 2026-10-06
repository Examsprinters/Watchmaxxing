import React, { useState } from 'react';
import { 
  Send, 
  Calendar, 
  Check, 
  Clock, 
  Users, 
  Star, 
  MessageSquare, 
  ArrowRight,
  ShieldCheck,
  Zap,
  X
} from 'lucide-react';

export const BookingSection: React.FC = () => {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedFormat, setSelectedFormat] = useState<string>('Бесплатная диагностика (25 мин)');
  const [userLevel, setUserLevel] = useState<string>('A2-B1 (Средний / понимаю с трудом)');
  const [userGoal, setUserGoal] = useState<string>('Смотреть фильмы и понимать речь на слух');
  const [studentName, setStudentName] = useState<string>('');
  const [studentContact, setStudentContact] = useState<string>('');

  const handleOpenModalWithFormat = (formatName: string) => {
    setSelectedFormat(formatName);
    setIsModalOpen(true);
  };

  const handleSendTelegramBooking = () => {
    const text = `Привет, Илья! Хочу записаться на уроки.\n\nФормат: ${selectedFormat}\nУровень: ${userLevel}\nЦель: ${userGoal}${studentName ? `\nИмя: ${studentName}` : ''}${studentContact ? `\nКонтакт: ${studentContact}` : ''}`;
    const encoded = encodeURIComponent(text);
    window.open(`https://t.me/ilialenskikh?text=${encoded}`, '_blank');
    setIsModalOpen(false);
  };

  const formats = [
    {
      id: 'trial',
      title: 'Пробная диагностика',
      duration: '25 минут',
      badge: 'Бесплатно',
      badgeColor: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/30',
      description: 'Идеально для первого знакомства. Проверим ваш уровень, определим пробелы в аудировании и составим план.',
      features: [
        'Определение текущего уровня восприятия',
        'Тест слуха на связную речь (Connected Speech)',
        'Персональные рекомендации и план обучения',
        'Ответы на любые вопросы по методике'
      ],
      ctaText: 'Записаться на диагностику',
      highlighted: false,
    },
    {
      id: 'individual',
      title: 'Индивидуальные уроки 1-на-1',
      duration: '60 минут / урок',
      badge: 'Самый популярный',
      badgeColor: 'bg-amber-500/20 text-amber-300 border-amber-400/30',
      description: 'Полное персональное ведение с Ильёй. 80% разговорной практики, разбор любимых сериалов и глубокая проработка слуха.',
      features: [
        'Индивидуальная программа под ваши цели',
        'Разбор реальных сцен из кино и сериалов',
        'Постановка произношения и интонаций',
        'Домашние задания с проверкой в тренажере',
        'Гибкий график и поддержка в Telegram'
      ],
      ctaText: 'Записаться на 1-на-1',
      highlighted: true,
    },
    {
      id: 'intensive',
      title: 'Интенсив по сериалам & аудированию',
      duration: 'Курс 4-6 недель',
      badge: 'Фокус на слух',
      badgeColor: 'bg-sky-500/20 text-sky-300 border-sky-400/30',
      description: 'Специальный практикум для тех, кто читает и пишет хорошо, но теряется при живом общении или просмотре фильмов.',
      features: [
        'Разбор всех типов редукций и связок звуков',
        'Современный сленг, идиомы и фразовые глаголы',
        'Ежедневные микро-диктанты в тренажере',
        'Разбор акцентов (British, American, Australian)'
      ],
      ctaText: 'Выбрать интенсив',
      highlighted: false,
    }
  ];

  return (
    <section id="booking-section" className="relative w-full mb-14 sm:mb-20">
      
      {/* Section Header */}
      <div className="flex flex-col items-center text-center max-w-3xl mx-auto mb-10 sm:mb-12">
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-sky-500/10 border border-sky-400/30 text-sky-300 text-xs font-medium mb-3">
          <Calendar className="w-3.5 h-3.5 text-sky-400" />
          <span>Запись на занятия</span>
        </div>

        <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
          Форматы обучения и запись на уроки
        </h2>
        <p className="text-xs sm:text-sm text-stone-300 mt-2 max-w-xl">
          Выберите подходящий формат или напишите напрямую в Telegram, чтобы обсудить ваши цели и подобрать удобное время.
        </p>
      </div>

      {/* Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {formats.map((f) => (
          <div
            key={f.id}
            className={`relative rounded-3xl p-6 sm:p-7 backdrop-blur-2xl flex flex-col justify-between transition-all duration-300 border ${
              f.highlighted
                ? 'bg-gradient-to-b from-amber-500/[0.09] via-white/[0.04] to-white/[0.02] border-amber-400/40 shadow-[0_15px_40px_rgba(245,158,11,0.15)] scale-[1.02] md:-translate-y-1'
                : 'bg-white/[0.03] border-white/[0.08] hover:bg-white/[0.05] hover:border-white/[0.15] shadow-[0_12px_35px_rgba(0,0,0,0.35)]'
            }`}
          >
            {f.highlighted && (
              <div className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-0.5 rounded-full bg-amber-400 text-stone-950 text-[10px] font-bold tracking-wider uppercase shadow-md flex items-center gap-1">
                <Star className="w-3 h-3 fill-current" />
                <span>Рекомендуем</span>
              </div>
            )}

            <div>
              {/* Top Row */}
              <div className="flex items-start justify-between gap-2 mb-3">
                <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${f.badgeColor}`}>
                  {f.badge}
                </span>
                <div className="flex items-center gap-1 text-[11px] text-stone-400 font-medium">
                  <Clock className="w-3.5 h-3.5 text-stone-400" />
                  <span>{f.duration}</span>
                </div>
              </div>

              {/* Title & Description */}
              <h3 className="text-lg sm:text-xl font-bold text-white mb-2 leading-snug">
                {f.title}
              </h3>
              <p className="text-xs text-stone-300 leading-relaxed mb-6">
                {f.description}
              </p>

              {/* Features List */}
              <div className="space-y-2.5 mb-8">
                {f.features.map((feat, i) => (
                  <div key={i} className="flex items-start gap-2.5 text-xs text-stone-200">
                    <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>{feat}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Bottom Button */}
            <div>
              <button
                type="button"
                onClick={() => handleOpenModalWithFormat(f.title)}
                className={`w-full py-3 px-4 rounded-2xl font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all duration-300 cursor-pointer ${
                  f.highlighted
                    ? 'bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-stone-950 shadow-[0_8px_20px_rgba(245,158,11,0.25)]'
                    : 'bg-white/[0.08] hover:bg-white/[0.14] text-white border border-white/[0.1]'
                }`}
              >
                <span>{f.ctaText}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Direct Telegram Banner */}
      <div className="mt-8 rounded-2xl p-5 sm:p-6 bg-gradient-to-r from-sky-500/[0.08] via-blue-500/[0.05] to-transparent border border-sky-400/20 backdrop-blur-xl flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-2xl bg-sky-500/20 text-sky-400 border border-sky-400/30 flex items-center justify-center shrink-0">
            <Send className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-sm font-bold text-white">Есть вопрос или хотите обсудить расписание?</h4>
            <p className="text-xs text-stone-400 mt-0.5">
              Напишите мне лично в Telegram: отвечу, подскажу по уровню и согласуем удобное время для созвона.
            </p>
          </div>
        </div>

        <a
          href="https://t.me/ilialenskikh"
          target="_blank"
          rel="noopener noreferrer"
          className="px-4 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-white font-semibold text-xs flex items-center gap-1.5 shrink-0 shadow-md transition-colors"
        >
          <Send className="w-3.5 h-3.5" />
          <span>Написать @ilialenskikh</span>
        </a>
      </div>

      {/* Booking Dialog Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-[#12141a] border border-white/10 rounded-3xl p-6 sm:p-8 max-w-lg w-full shadow-2xl relative text-stone-100">
            
            <button
              onClick={() => setIsModalOpen(false)}
              className="absolute top-5 right-5 p-2 rounded-xl text-stone-400 hover:text-white hover:bg-white/10 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 text-amber-400 text-xs font-semibold mb-1">
              <Zap className="w-4 h-4" />
              <span>Быстрая запись на урок</span>
            </div>

            <h3 className="text-xl font-bold text-white mb-4">
              Записаться к Илье Ленских
            </h3>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-stone-300 mb-1.5">
                  Выбранный формат:
                </label>
                <select
                  value={selectedFormat ?? ''}
                  onChange={(e) => setSelectedFormat(e.target.value)}
                  className="w-full bg-white/[0.05] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white focus:outline-none focus:border-amber-400"
                >
                  <option value="Бесплатная диагностика (25 мин)" className="bg-stone-900 text-white">Бесплатная диагностика (25 мин)</option>
                  <option value="Индивидуальные уроки 1-на-1 (60 мин)" className="bg-stone-900 text-white">Индивидуальные уроки 1-на-1 (60 мин)</option>
                  <option value="Интенсив по сериалам & аудированию" className="bg-stone-900 text-white">Интенсив по сериалам & аудированию</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-300 mb-1.5">
                  Ваш примерный уровень английского:
                </label>
                <select
                  value={userLevel ?? ''}
                  onChange={(e) => setUserLevel(e.target.value)}
                  className="w-full bg-white/[0.05] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white focus:outline-none focus:border-amber-400"
                >
                  <option value="A1-A2 (Начинающий / база со школы)" className="bg-stone-900 text-white">A1-A2 (Начинающий / база со школы)</option>
                  <option value="A2-B1 (Средний / понимаю с трудом)" className="bg-stone-900 text-white">A2-B1 (Средний / понимаю с трудом)</option>
                  <option value="B2 (Уверенный / хочу понимать беглую речь)" className="bg-stone-900 text-white">B2 (Уверенный / хочу понимать беглую речь)</option>
                  <option value="C1+ (Продвинутый / сленг и акценты)" className="bg-stone-900 text-white">C1+ (Продвинутый / сленг и акценты)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-300 mb-1.5">
                  Главная цель:
                </label>
                <select
                  value={userGoal ?? ''}
                  onChange={(e) => setUserGoal(e.target.value)}
                  className="w-full bg-white/[0.05] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white focus:outline-none focus:border-amber-400"
                >
                  <option value="Смотреть фильмы и сериалы в оригинале" className="bg-stone-900 text-white">Смотреть фильмы и сериалы в оригинале</option>
                  <option value="Свободно общаться в поездках и за рубежом" className="bg-stone-900 text-white">Свободно общаться в поездках и за рубежом</option>
                  <option value="Работа / IT / прохождение собеседований" className="bg-stone-900 text-white">Работа / IT / прохождение собеседований</option>
                  <option value="Преодолеть языковой барьер и страх говорить" className="bg-stone-900 text-white">Преодолеть языковой барьер и страх говорить</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-300 mb-1.5">
                  Ваше имя (необязательно):
                </label>
                <input
                  type="text"
                  placeholder="Например, Алексей"
                  value={studentName ?? ''}
                  onChange={(e) => setStudentName(e.target.value)}
                  className="w-full bg-white/[0.05] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm text-white focus:outline-none focus:border-amber-400"
                />
              </div>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={handleSendTelegramBooking}
                  className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-400 hover:to-blue-500 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-[0_10px_25px_rgba(14,165,233,0.3)] transition-all cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  <span>Отправить заявку в Telegram</span>
                </button>
                <p className="text-[11px] text-stone-400 text-center mt-2.5">
                  Откроется чат с Ильёй в Telegram с готовым заполненным текстом заявки
                </p>
              </div>
            </div>

          </div>
        </div>
      )}

    </section>
  );
};
