export const CONTENT = {
  brand: 'دندونتي',
  password: {
    promptLabel: 'تاريخ أول يوم اتقابلنا فيه',
    placeholder: 'يوم / شهر / سنة',
    submitLabel: 'افتحي المفاجأة',
    wrongMessage: 'يعني مش فاكرة تاريخ أول يوم تقابلنا\u00A0😔💔',
    hintMessage: 'التاريخ دا هو تاريخ البنك يادودو',
    rightMessage: 'لسه فاكرة التاريخ دا يا قلبي 🥹♥️',
    loveMessage: 'بحبك يا دودو',
    photoLoadError: 'حصلت مشكلة بسيطة في تحميل المفاجأة، جربي تاني يا دودو.',
  },
  teaser: {
    text: 'فيه مفاجأة صغيرة مستنياكي...',
    countdown: ['3', '2', '1'] as const,
  },
  gift: {
    hint: 'اضغطي على الهدية',
  },
  greetings: {
    first: 'كل عام وانتي بخير يا حبيبتي',
    second: 'جعله الله عاما جديدا سعيدا علينا ❤️',
    third: 'Dandonty 🫂♥️',
  },
  letterParagraphs: [
    [
      'عارفه يا دودو أنا هفضل احبك يا هبله انتي',
      'وقلبي يادوب يادوب يادوب على قدك يا عبيطة 😂،',
      'ف أكيد مش هحب حد غير 🌝،',
      'ركزي بقى يا عبيطة😘🥰.',
    ],
    [
      'عاوزك دائماً جنبي لباقي العمر،',
      'ولو في يوم زعلتي مني قوليلي،',
      'وأنا وعد مني هحاول ما ازعلك في يوم،',
      'كذلك انتي عاوزك تسمعي الكلام بقى ياشيخة وما تزهقيني بقى 🙂،',
      'دودو بحبك 😉 ... عاوز بوسة بقى 🙂🌝.',
    ],
  ] as const,
  comedy: {
    kiss: 'عاوز بوسة بقى 🙂🌝',
    justThat: 'بس كده 🙂',
    orWait: 'ولا أقولك',
    together: 'دا حتى الهدية مش هتحلى غير بوجودنا سوا يابنت يا دودو 😁',
    takeThis: 'خد دي ....',
  },
  book: {
    title: 'أجمل الذكريات',
    coverAlt: 'كتاب أجمل الذكريات',
  },
  specialMemory: {
    introLine: 'وأجمل ذكرى في السنة كلها',
    suspenseWord: 'هي',
    afterVideoLine: 'ياروحي انتي يا دندن🥹',
    voiceIntroLine: 'وأنا كمان عاوز أقولك حاجة',
    beforeHologramLine: 'وأجمل صورة في السنة',
    videoSrc: './media/special-memory.mp4',
    voiceSrc: './media/voice-note.m4a',
  },
  finale: {
    caption: 'سوا سوا طول العمر بإذن الله\u00A0🫂❤️',
    whatsappLabel: 'واتساب',
    whatsappPhone: '201028793940',
    whatsappMessage: 'بحبك ومبسوطة إنك في حياتي 🫂♥️ وعاوزة بوسة فعلًا بقى 😂♥️',
    whatsappMissing: 'تطبيق واتساب غير مثبت على هذا الجهاز حاليًا 💚',
  },
} as const;

export type SceneId =
  | 'password'
  | 'teaser'
  | 'gift'
  | 'greetings'
  | 'letter'
  | 'comedy'
  | 'book'
  | 'special'
  | 'hologram';
