/** Los tipos de la landing: los textos (de la base, claves `landing.*`) ya rearmados. */
export type LandingLocale = "es" | "en";

export type LandingTexts = {
  meta: {
    title: string;
    description: string;
  };
  nav: {
    sections: string;
    skip: string;
    booking: string;
    checkin: string;
    product: string;
    price: string;
    faq: string;
    language: string;
    login: string;
    request: string;
  };
  hero: {
    badge: string;
    title1: string;
    title2: string;
    lead: string;
    ask: string;
    askPlaceholder: string;
    attach: string;
    attachTitle: string;
    send: string;
    demoNote: string;
    suggestions: string[];
    scrollHint: string;
    file: string;
  };
  /** Lo que hace el programa: título y frase de cada cosa. */
  how: { title: string; items: string[][] };
  day: {
    title: string;
    lead: string;
    time: string;
    before: string;
    after: string;
    /** Hora, cómo es hoy y cómo es con hostar.ia. */
    rows: string[][];
  };
  book: {
    title: string;
    lead: string;
    example: string;
    /** Cómo se nombra a cada uno para quien usa lector de pantalla. */
    guest: string;
    ai: string;
    /** Quién habla («guest» o «ai») y qué dice. */
    chat: string[][];
  };
  checkin: {
    title: string;
    lead: string;
    guest: { title: string; hello: string; fields: string[][]; action: string; done: string };
    desk: { title: string; waiting: string; text: string; action: string; done: string };
    again: string;
  };
  manifesto: {
    text: string;
    aiWords: string[];
  };
  story: {
    chapters: {
      num: string;
      title: string;
      text: string;
    }[];
    side: string[];
    hotel: string;
    overview: {
      title: string;
      subtitle: string;
      cards: { title: string; figures: string[][]; note?: string; link: string }[];
      note: string;
    };
    incoming: {
      title: string;
      sub: string;
      columns: { title: string; count: string; cards: string[][] }[];
    };
    rates: {
      title: string;
      sub: string;
      month: string;
      plan: string;
      types: string[];
      days: string[];
      proposal: string;
      why: string[];
      confirm: string;
      notNow: string;
    };
  };
  product: {
    title: string;
    lead: string;
    attach: {
      ins: string[];
      outs: string[];
      title: string;
      text: string;
    };
    planning: {
      title: string;
      text: string;
    };
    team: {
      title: string;
      text: string;
    };
  };
  steps: {
    title: string;
    lead: string;
    items: string[][];
  };
  price: {
    title: string;
    text: string;
    rooms: string;
    month: string;
    minimum: string;
    fees: string[][];
  };
  founders: {
    title: string;
    lead: string;
    perks: string[];
  };
  form: {
    greet: string;
    greetName: string;
    greetHotel: string;
    name: string;
    hotel: string;
    email: string;
    rooms: string;
    roomOptions: {
      "1-10": string;
      "11-30": string;
      "31-80": string;
      "80+": string;
    };
    town: string;
    website: string;
    consent: string;
    submit: string;
    sending: string;
    errName: string;
    errEmail: string;
    errTown: string;
    errOk: string;
    errSend: string;
    errHuman: string;
    sentTitle: string;
    sentText: string;
  };
  faq: {
    title: string;
    items: string[][];
  };
  demo: {
    done: string;
    applied: string;
    confirm: string;
    notNow: string;
    fileAsk: string;
    myFile: string;
    generic: string;
    s0: {
      text: string;
      file: string;
      intro: string;
      map: string[][];
      ok: string;
      yes: string;
      no: string;
    };
    s1: {
      text: string;
      intro: string;
      days: string[];
    };
    s2: {
      text: string;
      intro: string;
      why: string;
    };
    s3: {
      text: string;
      intro: string;
      sent: string;
    };
    match: {
      file: string;
      occ: string;
      rate: string;
      reg: string;
    };
  };
};

/** Los textos ya preparados para pintar. */
export type LandingCopy = Omit<LandingTexts, "story" | "day"> & {
  story: Omit<LandingTexts["story"], "chapters"> & {
    chapters: LandingTexts["story"]["chapters"][number][];
  };
  day: Omit<LandingTexts["day"], "rows"> & {
    rows: { time: string; before: string; after: string }[];
  };
};

/** Lo que necesita la parte interactiva (la conversación y el manifiesto): solo texto. */
export type DemoCopy = LandingCopy["demo"] & {
  aiWords: string[];
};
