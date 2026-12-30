"use client";

import { useEffect } from "react";
import { richNodes } from "@/lib/rich";
import type { DemoCopy } from "../landingTypes";

/**
 * Lo que se mueve en la landing: la conversación de demostración, los ojos de la chispa, los
 * capítulos fijos y el manifiesto que se enciende.
 *
 * Es decoración sobre un HTML que ya llegó pintado del servidor: si este archivo no carga, la
 * página se lee entera igual (lo que importa a Google y a quien navega sin JavaScript). Por eso
 * no es React «de verdad», sino un efecto que engancha el DOM, como el boceto, y que lo suelta
 * todo al salir (`cleanup`): con navegación de cliente, nada se queda escuchando en /login.
 *
 * Lo que escribe el visitante va siempre como texto (`textContent`), nunca como HTML.
 */
export const LandingEffects = ({ copy }: { copy: DemoCopy }) => {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>(".landing");
    if (!root) return;
    const cleanups: (() => void)[] = [];
    let alive = true;
    const on = <K extends keyof WindowEventMap>(
      target: Window | Element | Document,
      type: K | string,
      handler: (event: never) => void,
      options?: AddEventListenerOptions,
    ) => {
      target.addEventListener(type, handler as EventListener, options);
      cleanups.push(() => target.removeEventListener(type, handler as EventListener, options));
    };
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const later = (fn: () => void, ms: number) => {
      const id = setTimeout(() => {
        timers.delete(id);
        if (alive) fn();
      }, ms);
      timers.add(id);
    };

    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const $ = <T extends Element = HTMLElement>(selector: string, scope: ParentNode = root) =>
      scope.querySelector(selector) as T;
    const $$ = <T extends Element = HTMLElement>(selector: string, scope: ParentNode = root) => [
      ...scope.querySelectorAll<T & Element>(selector),
    ];
    const wait = (ms: number) => new Promise<void>((resolve) => later(resolve, reduce ? 0 : ms));
    const el = (tag: string, cls?: string, text?: string) => {
      const node = document.createElement(tag);
      if (cls) node.className = cls;
      if (text != null) node.textContent = text;
      return node;
    };
    // Texto con **negrita**, sin innerHTML: los textos se editan en la consola.
    const html = (tag: string, text: string) => {
      const node = el(tag);
      node.append(...richNodes(text));
      return node;
    };

    // Foco de luz que sigue al ratón
    // Como mucho una vez por fotograma: el ratón manda más movimientos que la pantalla pinta.
    for (const spot of $$(".spot")) {
      let frame = 0;
      on(spot, "pointermove", (event: PointerEvent) => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => {
          const r = spot.getBoundingClientRect();
          spot.style.setProperty("--mx", `${event.clientX - r.left}px`);
          spot.style.setProperty("--my", `${event.clientY - r.top}px`);
        });
      });
    }
    for (const tile of $$(".tile")) {
      on(tile, "pointermove", (event: PointerEvent) => {
        const r = tile.getBoundingClientRect();
        tile.style.setProperty("--tx", `${event.clientX - r.left}px`);
        tile.style.setProperty("--ty", `${event.clientY - r.top}px`);
      });
    }

    // Los ojos de la chispa siguen al ratón. Una vez por fotograma, primero se miden todas y
    // luego se mueven (medir y escribir alternando obliga al navegador a recolocar la página en
    // cada paso), y las variables van en la cara, no en la chispa entera con su sombra.
    let eyesFrame = 0;
    on(
      window,
      "pointermove",
      (event: PointerEvent) => {
        cancelAnimationFrame(eyesFrame);
        eyesFrame = requestAnimationFrame(() => {
          const visible = [];
          for (const orb of document.querySelectorAll<HTMLElement>(".landing .orb")) {
            const face = orb.querySelector<HTMLElement>(".face");
            const r = orb.getBoundingClientRect();
            if (face && r.bottom >= 0 && r.top <= innerHeight) visible.push({ face, r });
          }
          for (const { face, r } of visible) {
            const dx = event.clientX - (r.left + r.width / 2);
            const dy = event.clientY - (r.top + r.height / 2);
            const d = Math.hypot(dx, dy) || 1;
            const k = Math.min(1, d / 400) * r.width * 0.04;
            face.style.setProperty("--lx", `${(dx / d) * k}px`);
            face.style.setProperty("--ly", `${(dy / d) * k}px`);
          }
        });
      },
      { passive: true },
    );

    // ——— La conversación del hero ———
    const orb = $("#orb");
    const thread = $("#thread");
    const input = $<HTMLInputElement>("#ask");
    const chip = $("#attChip");
    const attName = $("#attName");
    on(orb, "animationend", (event: AnimationEvent) => {
      if (event.animationName === "arrive") orb.classList.add("landed");
    });
    if (reduce) orb.classList.add("landed");
    const mood = (state?: string) => {
      orb.classList.remove("listening", "thinking", "happy");
      if (state) orb.classList.add(state);
    };
    const acts = (yes: string, no: string) => {
      const box = el("div", "acts");
      const y = el("button", "yes", yes) as HTMLButtonElement;
      const n = el("button", "no", no) as HTMLButtonElement;
      y.type = n.type = "button";
      y.addEventListener("click", () => {
        y.textContent = copy.done;
        y.classList.add("done");
        n.remove();
        mood("happy");
        later(() => mood(), 1600);
      });
      n.addEventListener("click", () => {
        box.remove();
        mood();
      });
      box.append(y, n);
      return box;
    };
    type Scene = { text?: string; file?: string; reply: () => HTMLElement };
    const SCENES: Scene[] = [
      {
        text: copy.s0.text,
        file: copy.s0.file,
        reply: () => {
          const wrap = el("div");
          wrap.append(html("div", copy.s0.intro));
          const card = el("div", "card");
          copy.s0.map.forEach(([from, to], index) => {
            const row = el("div", "maprow");
            row.style.animationDelay = `${index * 0.15}s`;
            row.append(el("code", undefined, from), el("span", undefined, "→"));
            row.append(el("span", undefined, to), el("span", "ok", "✓"));
            card.append(row);
          });
          const progress = el("div", "progress");
          progress.append(el("i"));
          card.append(progress, el("div", undefined, copy.s0.ok));
          wrap.append(card, acts(copy.s0.yes, copy.s0.no));
          return wrap;
        },
      },
      {
        text: copy.s1.text,
        reply: () => {
          const wrap = el("div");
          wrap.append(html("div", copy.s1.intro));
          const card = el("div", "card");
          const bars = el("div", "bars");
          const axis = el("div", "bars-x");
          [55, 82, 96, 90, 48].forEach((height, index) => {
            const bar = el("i", height > 85 ? "hot" : "");
            bar.style.setProperty("--h", `${height}%`);
            bar.style.animationDelay = `${index * 0.1}s`;
            bars.append(bar);
            axis.append(el("span", undefined, copy.s1.days[index]));
          });
          card.append(bars, axis);
          wrap.append(card);
          return wrap;
        },
      },
      {
        text: copy.s2.text,
        reply: () => {
          const wrap = el("div");
          wrap.append(html("div", copy.s2.intro), el("div", "card", copy.s2.why));
          wrap.append(acts(copy.confirm, copy.notNow));
          return wrap;
        },
      },
      {
        text: copy.s3.text,
        reply: () => {
          const wrap = el("div");
          wrap.append(el("div", undefined, copy.s3.intro));
          const card = el("div", "card check-list");
          [
            "Lucía Ortega · 104",
            "James Smith · 101",
            "Giulia Rossi · 102",
            "Pablo Martín · 203",
          ].forEach((name, index) => {
            const row = el("div");
            row.style.animationDelay = `${index * 0.25}s`;
            row.append(el("span", undefined, name), el("em", undefined, copy.s3.sent));
            card.append(row);
          });
          wrap.append(card);
          return wrap;
        },
      },
    ];
    const GENERIC: Scene = { reply: () => html("div", copy.generic) };
    let busy = false;
    let demoOn = true;
    /** Cada escena lleva su turno: lo que pide la persona corta la que esté a medias. */
    let turn = 0;

    const run = async (scene: Scene, typed = false) => {
      if (!alive) return;
      const mine = ++turn;
      const stale = () => !alive || mine !== turn;
      busy = true;
      const ask = typed ? input.value : (scene.text ?? "");
      if (scene.file && !typed) {
        attName.textContent = scene.file;
        chip.classList.add("on");
      }
      if (!typed) {
        mood("listening");
        input.value = "";
        for (const ch of ask) {
          input.value += ch;
          await wait(32);
          if (stale()) return;
        }
        await wait(350);
      }
      if (stale()) return;
      const user = el("div", "msg-user");
      if (chip.classList.contains("on")) {
        const attachment = el("div", "att");
        const kind = el("span", "xls", "XLS");
        kind.style.cssText = "width:20px;height:20px;font-size:9px";
        attachment.append(kind, el("span", undefined, attName.textContent ?? ""));
        user.append(attachment);
        chip.classList.remove("on");
      }
      user.append(document.createTextNode(ask));
      input.value = "";
      thread.replaceChildren(user);
      mood("thinking");
      const ai = el("div", "msg-ai");
      const bubble = el("div", "bubble typing");
      bubble.append(el("span"), el("span"), el("span"));
      ai.append(bubble);
      thread.append(ai);
      await wait(1100);
      if (stale()) return;
      bubble.className = "bubble";
      bubble.replaceChildren(scene.reply());
      mood();
      busy = false;
    };
    const demo = async () => {
      await wait(1900);
      for (let index = 0; demoOn && alive; index = (index + 1) % SCENES.length) {
        await run(SCENES[index] as Scene);
        await wait(4800);
      }
    };
    const stopDemo = () => {
      demoOn = false;
    };
    on(input, "focus", () => {
      stopDemo();
      mood("listening");
    });
    on(input, "blur", () => {
      if (!busy) mood();
    });
    const match = (pattern: string, text: string) => new RegExp(pattern).test(text);
    on($("#composer"), "submit", (event: SubmitEvent) => {
      event.preventDefault();
      stopDemo();
      const question = input.value.trim().toLowerCase();
      const attached = chip.classList.contains("on");
      if (!question && !attached) return;
      const scene =
        attached || match(copy.match.file, question)
          ? SCENES[0]
          : match(copy.match.occ, question)
            ? SCENES[1]
            : match(copy.match.rate, question)
              ? SCENES[2]
              : match(copy.match.reg, question)
                ? SCENES[3]
                : GENERIC;
      if (!input.value) input.value = copy.fileAsk;
      run(scene as Scene, true);
    });
    on($("#attach"), "click", () => {
      stopDemo();
      attName.textContent = copy.myFile;
      chip.classList.add("on");
      input.focus();
    });
    for (const button of $$<HTMLButtonElement>("#suggest button")) {
      on(button, "click", () => {
        stopDemo();
        run(SCENES[Number(button.dataset.s)] as Scene);
      });
    }

    // ——— Manifiesto: cada palabra se enciende al bajar ———
    const manifesto = $("#manifesto");
    const original = manifesto.textContent ?? "";
    manifesto.replaceChildren(
      ...original
        .trim()
        .split(/\s+/)
        .flatMap((word, index) => {
          const span = el("span", `w${copy.aiWords.includes(word) ? " ai-w" : ""}`, word);
          return index ? [document.createTextNode(" "), span] : [span];
        }),
    );
    cleanups.push(() => {
      manifesto.textContent = original;
    });
    const words = $$(".w", manifesto);

    // ——— Historia fija ———
    const story = $(".story");
    const chapters = $$(".chapter");
    const screens = $$(".screen");
    const railBars = $$("#rail b");
    const sideItems = $$(".side .it[data-k]");
    const rateYes = $("#rateYes");
    let chapter = -1;
    let rateTimer: ReturnType<typeof setTimeout> | undefined;
    const applyRates = () => {
      $("#rates").classList.add("applied");
      rateYes.textContent = copy.applied;
      rateYes.classList.add("done");
    };
    const setChapter = (index: number) => {
      if (index === chapter) return;
      chapter = index;
      chapters.forEach((node, k) => {
        node.classList.toggle("on", k === index);
      });
      screens.forEach((node, k) => {
        node.classList.toggle("on", k === index);
        node.classList.remove("applied");
      });
      for (const item of sideItems) item.classList.toggle("on", Number(item.dataset.k) === index);
      clearTimeout(rateTimer);
      rateYes.textContent = copy.confirm;
      rateYes.classList.remove("done");
      if (index === 2) rateTimer = setTimeout(applyRates, 3200);
    };
    cleanups.push(() => clearTimeout(rateTimer));
    on(rateYes, "click", applyRates);

    // ——— Todo lo que depende del scroll ———
    const steps = $("#steps");
    const line = $("#line");
    const dots = $$(".step", steps);
    const clamp = (value: number, max = 1) => Math.max(0, Math.min(max, value));
    const onScroll = () => {
      const mr = manifesto.getBoundingClientRect();
      const mp = clamp((innerHeight * 0.8 - mr.top) / (mr.height + innerHeight * 0.3));
      const lit = reduce ? words.length : Math.floor(mp * words.length * 1.1);
      words.forEach((word, index) => {
        word.classList.toggle("lit", index < lit);
      });
      if (innerWidth > 980) {
        const sr = story.getBoundingClientRect();
        const sp = clamp(-sr.top / (sr.height - innerHeight), 0.999);
        setChapter(Math.floor(sp * chapters.length));
        railBars.forEach((bar, k) => {
          bar.style.setProperty("--p", `${clamp(sp * chapters.length - k) * 100}%`);
        });
      }
      const r = steps.getBoundingClientRect();
      const p = reduce ? 1 : clamp((innerHeight * 0.85 - r.top) / (r.height + innerHeight * 0.35));
      line.setAttribute("stroke-dashoffset", String(1 - p));
      dots.forEach((dot, index) => {
        dot.classList.toggle("on", p >= index / (dots.length - 1) - 0.02);
      });
    };
    on(window, "scroll", onScroll, { passive: true });
    on(window, "resize", onScroll);
    if (innerWidth <= 980) {
      for (const screen of screens) screen.classList.remove("on");
      let k = 0;
      setChapter(0);
      const id = setInterval(() => {
        k = (k + 1) % chapters.length;
        setChapter(k);
      }, 5000);
      cleanups.push(() => clearInterval(id));
    }
    onScroll();

    // ——— Aparecer al entrar en pantalla ———
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const target = entry.target as HTMLElement;
          io.unobserve(target);
          target.classList.add("in");
        }
      },
      { threshold: 0.18 },
    );
    for (const node of $$(".reveal")) io.observe(node);
    cleanups.push(() => io.disconnect());

    if (reduce) run(SCENES[1] as Scene);
    else demo();

    return () => {
      alive = false;
      for (const id of timers) clearTimeout(id);
      for (const cleanup of cleanups) cleanup();
    };
  }, [copy]);

  return null;
};
