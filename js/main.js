/* =========================================================
   CARDIOLAGO — interações
   ========================================================= */
(() => {
  "use strict";

  const WA_NUMBER = "5561983352220";
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => [...c.querySelectorAll(s)];
  const DPR = Math.min(window.devicePixelRatio || 1, 2);

  /* ---------- formas de onda ---------- */
  const g = (x, m, s, a) => a * Math.exp(-((x - m) ** 2) / (2 * s * s));
  // um ciclo de ECG (fase 0..1)
  const ecgShape = (p) =>
    g(p, .16, .025, .12) + g(p, .285, .008, -.12) + g(p, .31, .009, 1) + g(p, .335, .011, -.26) + g(p, .55, .045, .27);
  // batimento centrado em dt (segundos) para traçados guiados por toque
  const beatAt = (dt) =>
    g(dt, -.13, .02, .12) + g(dt, -.025, .007, -.12) + g(dt, 0, .008, 1) + g(dt, .025, .009, -.26) + g(dt, .22, .04, .27);
  const pressureShape = (p) => {
    const up = p < .12 ? Math.sin((p / .12) * Math.PI / 2) : Math.exp(-(p - .12) * 4.2);
    return up * .95 - g(p, .34, .012, .12) + g(p, .39, .03, .16) - .05;
  };
  const dopplerShape = (p) => g(p, .1, .025, 1) - g(p, .21, .025, .32) + g(p, .31, .03, .14);
  const aortaShape = (p) => g(p, .12, .04, .9) + g(p, .2, .05, .25) - .02;
  const sleepShape = (p, t) => {
    const dip = Math.max(0, Math.sin(t * .9) ) ** 6 * .6;
    return .55 + Math.sin(p * Math.PI * 2) * .04 - dip + Math.sin(t * 3.1) * .02;
  };

  function fitCanvas(c) {
    const r = c.getBoundingClientRect();
    c.width = Math.max(1, Math.round(r.width * DPR));
    c.height = Math.max(1, Math.round(r.height * DPR));
    return { w: c.width, h: c.height };
  }

  /* ---------- preloader ---------- */
  const preloader = $("#preloader");
  const finishLoad = () => {
    preloader.classList.add("is-done");
    document.body.classList.add("is-loaded");
    setTimeout(() => $$("[data-split]").forEach((el) => isInView(el) && el.classList.add("is-in")), 200);
  };
  const t0 = performance.now();
  window.addEventListener("load", () => setTimeout(finishLoad, Math.max(0, 1700 - (performance.now() - t0))));
  setTimeout(finishLoad, 4000); // segurança

  /* ---------- split text ---------- */
  $$("[data-split]").forEach((el) => {
    let i = 0;
    const walk = (node) => {
      [...node.childNodes].forEach((n) => {
        if (n.nodeType === 3) {
          const frag = document.createDocumentFragment();
          n.textContent.split(/(\s+)/).forEach((part) => {
            if (!part) return;
            if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(" ")); return; }
            const w = document.createElement("span"); w.className = "w";
            const s = document.createElement("span"); s.textContent = part; s.style.setProperty("--i", i++);
            w.appendChild(s); frag.appendChild(w);
          });
          n.replaceWith(frag);
        } else if (n.nodeType === 1) walk(n);
      });
    };
    walk(el);
  });

  const isInView = (el) => { const r = el.getBoundingClientRect(); return r.top < innerHeight * .92 && r.bottom > 0; };

  /* ---------- reveal ---------- */
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      if (e.target.matches("[data-split]") && !document.body.classList.contains("is-loaded")) return;
      e.target.classList.add("is-in");
      io.unobserve(e.target);
    });
  }, { threshold: .15, rootMargin: "0px 0px -6% 0px" });
  const observeReveals = (root = document) => $$(".reveal, [data-split], .footer__ecg", root).forEach((el) => io.observe(el));
  observeReveals();
  // stagger em grupos
  $$(".amenities .reveal, .faq__list .reveal").forEach((el, i) => (el.style.transitionDelay = (i % 6) * 80 + "ms"));

  /* ---------- header ---------- */
  const header = $("#header");
  const progressPath = $("#progressPath");
  const pLen = progressPath.getTotalLength();
  progressPath.style.strokeDasharray = pLen;
  progressPath.style.strokeDashoffset = pLen;
  let lastY = scrollY, scrollVel = 0;
  const onScroll = () => {
    const y = scrollY;
    scrollVel += Math.abs(y - lastY);
    header.classList.toggle("is-scrolled", y > 30);
    header.classList.toggle("is-hidden", y > lastY && y > 500 && !document.body.classList.contains("is-locked"));
    lastY = y;
    const max = document.documentElement.scrollHeight - innerHeight;
    progressPath.style.strokeDashoffset = pLen * (1 - Math.min(1, y / max));
  };
  addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  // nav ativa
  const navLinks = $$(".header__nav a");
  const navIO = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (e.isIntersecting) navLinks.forEach((a) => a.classList.toggle("is-active", a.getAttribute("href") === "#" + e.target.id));
    });
  }, { rootMargin: "-45% 0px -50% 0px" });
  $$("main section[id]").forEach((s) => navIO.observe(s));

  // menu mobile
  const burger = $("#burger"), mm = $("#mobileMenu");
  const toggleMenu = (open) => {
    burger.setAttribute("aria-expanded", open);
    mm.classList.toggle("is-open", open);
    document.body.classList.toggle("is-locked", open);
  };
  burger.addEventListener("click", () => toggleMenu(!mm.classList.contains("is-open")));
  $$("a", mm).forEach((a) => a.addEventListener("click", () => toggleMenu(false)));

  /* ---------- HERO: monitor de varredura ---------- */
  const heroCanvas = $("#heroEcg"), hctx = heroCanvas.getContext("2d");
  const mini = $("#miniEcg"), mctx = mini.getContext("2d");
  const bpmEl = $("#heroBpm");
  let hw, hh, buf, head = 0, phase = 0, bpm = 70, heroVisible = true;
  let mw, mh, mbuf, mhead = 0;
  const sizeHero = () => {
    ({ w: hw, h: hh } = fitCanvas(heroCanvas)); buf = new Float32Array(hw).fill(NaN); head = 0;
    ({ w: mw, h: mh } = fitCanvas(mini)); mbuf = new Float32Array(mw).fill(NaN); mhead = 0;
  };
  sizeHero();
  addEventListener("resize", debounce(sizeHero, 200));
  new IntersectionObserver(([e]) => (heroVisible = e.isIntersecting)).observe($(".hero"));

  const tickerEl = $(".ticker");
  // linha do monitor corre logo acima do letreiro, sem cruzar o texto
  const heroLineY = () => (tickerEl.offsetTop - 26) * DPR;
  let lastT = performance.now(), bpmShown = 70;
  function heroLoop(now) {
    const dt = Math.min(.05, (now - lastT) / 1000); lastT = now;
    // batimentos reagem à velocidade de rolagem
    const target = 68 + Math.min(52, scrollVel * .06);
    scrollVel *= .9;
    bpm += (target - bpm) * .04;
    phase += dt * bpm / 60;
    const v = 260 * DPR; // px/s
    const steps = Math.max(1, Math.round(v * dt));
    for (let i = 0; i < steps; i++) {
      const p = (phase - (steps - i) / steps * dt * bpm / 60) % 1;
      buf[Math.floor(head) % hw] = ecgShape((p + 1) % 1);
      head = (head + 1) % hw;
      mbuf[Math.floor(mhead) % mw] = ecgShape((p + 1) % 1);
      mhead = (mhead + (mw / hw) * 1.8) % mw;
    }
    if (heroVisible) {
      drawSweep(hctx, hw, hh, buf, head, {
        y: heroLineY(), amp: 48 * DPR,
        color: "rgba(180,22,45,.45)", width: 1.6 * DPR, gap: 70 * DPR, glow: "rgba(180,22,45,.9)",
      });
      drawSweep(mctx, mw, mh, mbuf, mhead, { y: mh * .7, amp: mh * .55, color: "#FF5A70", width: 1.6 * DPR, gap: 18 * DPR, glow: "#FF8C9C" });
      const rounded = Math.round(bpm);
      if (rounded !== bpmShown) { bpmShown = rounded; bpmEl.textContent = rounded; }
    }
    requestAnimationFrame(heroLoop);
  }
  function drawSweep(ctx, w, h, data, headPos, o) {
    ctx.clearRect(0, 0, w, h);
    ctx.lineWidth = o.width; ctx.strokeStyle = o.color; ctx.lineJoin = "round"; ctx.lineCap = "round";
    ctx.beginPath();
    let pen = false; const hp = Math.floor(headPos);
    for (let x = 0; x < w; x++) {
      const ahead = (x - hp + w) % w;
      if (ahead > 0 && ahead < o.gap) { pen = false; continue; }
      const val = data[x];
      if (Number.isNaN(val)) { pen = false; continue; }
      const y = o.y - val * o.amp;
      pen ? ctx.lineTo(x, y) : ctx.moveTo(x, y); pen = true;
    }
    ctx.stroke();
    const hv = data[(hp - 1 + w) % w];
    if (!Number.isNaN(hv)) {
      const hy = o.y - hv * o.amp;
      const grad = ctx.createRadialGradient(hp, hy, 0, hp, hy, 14 * DPR);
      grad.addColorStop(0, o.glow); grad.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(hp, hy, 14 * DPR, 0, Math.PI * 2); ctx.fill();
    }
  }
  if (!reduceMotion) requestAnimationFrame(heroLoop);
  else { for (let x = 0; x < hw; x++) buf[x] = ecgShape((x / (300 * DPR)) % 1); drawSweep(hctx, hw, hh, buf, hw - 1, { y: heroLineY(), amp: 48 * DPR, color: "rgba(180,22,45,.25)", width: 1.6, gap: 0, glow: "transparent" }); }

  /* ---------- SEU MOMENTO ---------- */
  const moments = [
    { kicker: "Prevenção", title: "Check-up para viver com mais tranquilidade", img: "assets/img/corrida-estrada.jpg",
      text: "Histórico familiar, pressão no limite, colesterol, rotina intensa ou início de atividade física: uma avaliação preventiva mapeia riscos cedo e transforma dados em um plano simples para o dia a dia.",
      chips: ["Check-up cardiológico", "Consulta cardiológica", "Teste ergométrico", "MAPA", "Bioimpedância"], service: "Check-up cardiológico" },
    { kicker: "Investigação", title: "Escutar o sintoma antes de pedir o exame", img: "assets/img/consulta-paciente.jpg",
      text: "Palpitações, cansaço fora do comum, falta de ar, tontura ou pressão descontrolada merecem atenção. Começamos pela sua história e indicamos apenas os exames que fazem sentido para o seu caso. Dor forte no peito agora? Ligue 192.",
      chips: ["Avaliação de arritmias", "Holter 24h", "MAPA", "Teste ergométrico", "Doppler vascular"], service: "Consulta cardiológica", motivo: "Sintomas" },
    { kicker: "Pré-operatório", title: "Risco cirúrgico sem correria", img: "assets/img/medico-estetoscopio.jpg",
      text: "Avaliação cardiológica pré-operatória objetiva, com os exames necessários e um relatório claro para o seu cirurgião e anestesista. Tudo resolvido no mesmo endereço.",
      chips: ["Risco cirúrgico cardiológico", "Teste ergométrico", "Doppler vascular", "Consulta com cirurgia cardíaca"], service: "Risco cirúrgico" },
    { kicker: "Acompanhamento", title: "Constância para quem já cuida do coração", img: "assets/img/consulta-sorriso.jpg",
      text: "Hipertensão, arritmias, marcapasso ou pós-procedimento: retornos regulares com a mesma equipe, exames comparáveis ao longo do tempo e decisões compartilhadas com você.",
      chips: ["Avaliação de marcapassos", "Cardiologia intervencionista", "Holter 24h", "MAPA"], service: "Arritmia ou marcapasso", motivo: "Acompanhamento" },
  ];
  const mPanel = $(".moment__panel"), mTabs = $$("[data-moment]");
  let mCurrent = 0;
  const renderMoment = (i, instant) => {
    const m = moments[i];
    const apply = () => {
      $("#momentKicker").textContent = m.kicker;
      $("#momentTitle").textContent = m.title;
      $("#momentText").textContent = m.text;
      $("#momentImg").src = m.img;
      $("#momentChips").innerHTML = m.chips.map((c) => `<li>${c}</li>`).join("");
      mPanel.classList.remove("is-swapping");
    };
    if (instant) return apply();
    mPanel.classList.add("is-swapping");
    setTimeout(apply, 380);
  };
  mTabs.forEach((b) => b.addEventListener("click", () => {
    const i = +b.dataset.moment; if (i === mCurrent) return;
    mCurrent = i;
    mTabs.forEach((t) => t.setAttribute("aria-selected", t === b));
    renderMoment(i);
  }));
  renderMoment(0, true);
  $("#momentCta").addEventListener("click", () => {
    const m = moments[mCurrent];
    openForm({ service: m.service, motivo: m.motivo });
  });

  /* ---------- CONSULTAS: imagem que segue o cursor ---------- */
  const float = $("#consultFloat"), floatImg = $("img", float);
  let fx = 0, fy = 0, tx = 0, ty = 0, floatOn = false;
  $$(".consult").forEach((li) => {
    li.addEventListener("mouseenter", () => { floatImg.src = li.dataset.img; float.classList.add("is-on"); floatOn = true; });
    li.addEventListener("mouseleave", () => { float.classList.remove("is-on"); floatOn = false; });
  });
  addEventListener("mousemove", (e) => { tx = e.clientX + 170; ty = e.clientY; }, { passive: true });
  (function floatLoop() {
    fx += (tx - fx) * .12; fy += (ty - fy) * .12;
    if (floatOn || float.classList.contains("is-on")) float.style.left = fx + "px", float.style.top = fy + "px";
    requestAnimationFrame(floatLoop);
  })();

  /* ---------- EXAMES ---------- */
  const exams = [
    { name: "Holter 24h", tag: "Ritmo", wave: "ecg", short: "O eletrocardiograma que acompanha um dia inteiro da sua rotina.",
      lead: "Registro contínuo do eletrocardiograma por 24 horas (ou mais), enquanto você segue sua vida normalmente.",
      facts: [["Para quê", "Investigar palpitações, arritmias, tonturas e desmaios, além de avaliar a resposta a tratamentos."], ["Como é", "Eletrodos adesivos no peito ligados a um gravador pequeno, preso à cintura."], ["Duração", "Instalação rápida. Você usa o aparelho por 24h e retorna para a retirada."], ["Preparo", "Tome banho antes, use roupa confortável e não molhe o aparelho. Anote sintomas e atividades no diário."]] },
    { name: "MAPA", tag: "Pressão", wave: "pressure", short: "Sua pressão medida ao longo de 24 horas, inclusive dormindo.",
      lead: "Monitorização Ambulatorial da Pressão Arterial: medidas automáticas e periódicas durante um dia e uma noite.",
      facts: [["Para quê", "Confirmar hipertensão, identificar o efeito do avental branco ou a hipertensão mascarada e ajustar tratamentos."], ["Como é", "Uma braçadeira no braço conectada a um monitor que mede a pressão sozinho, em intervalos."], ["Duração", "24 horas."], ["Preparo", "Banho antes, camisa de manga larga e rotina normal. Mantenha suas medicações, salvo orientação médica."]] },
    { name: "Teste Ergométrico", tag: "Esforço", wave: "ecg-fast", short: "Como seu coração responde quando o corpo acelera.",
      lead: "Eletrocardiograma durante esforço progressivo em esteira, com acompanhamento médico do início ao fim.",
      facts: [["Para quê", "Avaliar resposta do coração e da pressão ao esforço, capacidade física, sintomas no exercício e liberação para atividades."], ["Como é", "Caminhada em esteira com velocidade e inclinação crescentes, sempre monitorizada."], ["Duração", "Cerca de 30 a 40 minutos no total."], ["Preparo", "Roupa confortável e tênis, refeição leve até 2h antes, sem café ou cigarro. Pergunte ao médico sobre suas medicações."]] },
    { name: "Doppler de Membros Superiores", tag: "Vascular", wave: "doppler", short: "O fluxo de sangue nas artérias e veias dos braços.",
      lead: "Ultrassonografia com Doppler que mostra, em tempo real, como o sangue circula nos vasos dos membros superiores.",
      facts: [["Para quê", "Investigar dor, inchaço, diferença de pulso entre os braços, tromboses ou obstruções."], ["Como é", "Gel e um transdutor deslizando sobre a pele. Indolor e sem radiação."], ["Duração", "Em torno de 30 minutos."], ["Preparo", "Em geral não exige preparo. Use roupa que facilite o acesso aos braços."]] },
    { name: "Doppler de Membros Inferiores", tag: "Vascular", wave: "doppler", short: "Circulação das pernas avaliada com precisão e sem dor.",
      lead: "Ultrassonografia com Doppler das artérias e veias das pernas, para entender a circulação de ponta a ponta.",
      facts: [["Para quê", "Avaliar varizes, trombose venosa, má circulação e dor nas pernas ao caminhar."], ["Como é", "Exame de ultrassom com gel, deitado ou em pé conforme o vaso avaliado. Indolor."], ["Duração", "De 30 a 60 minutos, conforme o protocolo."], ["Preparo", "Em geral não exige preparo. Prefira roupas fáceis de retirar."]] },
    { name: "Doppler de Aorta", tag: "Vascular", wave: "aorta", short: "A principal artéria do corpo, observada em detalhe.",
      lead: "Ultrassonografia com Doppler da aorta abdominal, que avalia calibre, paredes e fluxo do maior vaso do corpo.",
      facts: [["Para quê", "Rastrear aneurismas e placas, especialmente após os 65 anos, em fumantes ou com histórico familiar."], ["Como é", "Ultrassom no abdome, com gel, deitado. Indolor."], ["Duração", "Em torno de 30 minutos."], ["Preparo", "Costuma pedir jejum de algumas horas. A equipe confirma o preparo no agendamento."]] },
    { name: "Exame do Sono Biologix", tag: "Sono", wave: "sleep", short: "Triagem de apneia do sono feita na sua própria cama.",
      lead: "Exame do sono domiciliar com sensor de oximetria conectado ao celular, para rastrear apneia obstrutiva do sono.",
      facts: [["Para quê", "Investigar ronco, pausas na respiração e sonolência diurna. A apneia está associada a hipertensão e arritmias."], ["Como é", "Você dorme em casa com um sensor no dedo. Os dados seguem para análise e laudo."], ["Duração", "Uma noite de sono."], ["Preparo", "Retire o esmalte do dedo do sensor, deixe o celular carregado e evite álcool na noite do exame."]] },
    { name: "Bioimpedância", tag: "Composição", wave: "bars", short: "Gordura, massa magra e água corporal em poucos minutos.",
      lead: "Análise da composição corporal que complementa a avaliação do risco cardiovascular e acompanha sua evolução.",
      facts: [["Para quê", "Entender a composição do corpo além do peso e acompanhar planos de saúde e emagrecimento."], ["Como é", "Rápido e indolor, em plataforma ou com eletrodos. Quem usa marcapasso deve informar a equipe."], ["Duração", "Poucos minutos."], ["Preparo", "Em geral: jejum de algumas horas, bexiga vazia, sem exercício intenso ou cafeína antes."]] },
  ];

  const waveFn = {
    "ecg": (p) => ecgShape(p),
    "ecg-fast": (p) => ecgShape(p),
    "pressure": (p) => pressureShape(p),
    "doppler": (p) => dopplerShape(p),
    "aorta": (p) => aortaShape(p),
    "sleep": (p, t) => sleepShape(p, t),
  };

  class Wave {
    constructor(canvas, type, opts = {}) {
      this.c = canvas; this.ctx = canvas.getContext("2d"); this.type = type; this.t = 0; this.on = false;
      this.color = opts.color || "#FF5A70"; this.fill = opts.fill;
      this.resize();
    }
    resize() { const s = fitCanvas(this.c); this.w = s.w; this.h = s.h; }
    draw(dt) {
      const { ctx, w, h } = this; this.t += dt;
      ctx.clearRect(0, 0, w, h);
      if (this.type === "bars") return this.bars();
      let period = w / 2.4, speed = 70 * DPR, baseY = h * .78, amp = h * .66;
      if (this.type === "ecg-fast") {
        const k = (this.t % 9) / 9; period = w / (1.8 + k * 3.5); speed = (60 + k * 120) * DPR;
      }
      if (this.type === "pressure") { baseY = h * .9; amp = h * .78; period = w / 2.2; }
      if (this.type === "doppler" || this.type === "aorta") { baseY = h * .82; amp = h * .74; period = w / 2.6; }
      if (this.type === "sleep") { baseY = h * .95; amp = h * .9; period = w / 1.5; speed = 26 * DPR; }
      this.off = (this.off || 0) + speed * dt;
      const fn = waveFn[this.type];
      const isFill = this.type === "doppler" || this.type === "aorta";
      ctx.beginPath();
      for (let x = 0; x <= w; x += 1) {
        const pos = (x + this.off) / period;
        let v = fn(pos % 1, this.t + x / period);
        if (isFill) v += (Math.random() - .5) * .05;
        const y = baseY - v * amp;
        x ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      if (isFill) {
        ctx.lineTo(w, baseY); ctx.lineTo(0, baseY); ctx.closePath();
        const gr = ctx.createLinearGradient(0, baseY - amp, 0, baseY);
        gr.addColorStop(0, "rgba(255,140,156,.9)"); gr.addColorStop(1, "rgba(255,90,112,.08)");
        ctx.fillStyle = gr; ctx.fill();
        ctx.strokeStyle = "rgba(255,255,255,.25)"; ctx.lineWidth = 1 * DPR;
        ctx.beginPath(); ctx.moveTo(0, baseY); ctx.lineTo(w, baseY); ctx.stroke();
      } else {
        ctx.strokeStyle = this.color; ctx.lineWidth = 1.6 * DPR; ctx.lineJoin = "round"; ctx.stroke();
        if (this.type === "sleep") {
          ctx.fillStyle = "rgba(255,255,255,.45)"; ctx.font = `${(innerWidth < 600 ? 18 : 10) * DPR}px Figtree, sans-serif`;
          ctx.fillText("SpO₂", 4 * DPR, (innerWidth < 600 ? 18 : 12) * DPR);
        }
      }
    }
    bars() {
      const { ctx, w, h } = this; const n = 22, gap = 4 * DPR, bw = (w - gap * (n - 1)) / n;
      for (let i = 0; i < n; i++) {
        const v = .25 + .7 * Math.abs(Math.sin(this.t * 1.3 + i * .55) * Math.cos(this.t * .7 + i * .21));
        const bh = v * h * .9;
        const gr = ctx.createLinearGradient(0, h - bh, 0, h);
        gr.addColorStop(0, "#FF8C9C"); gr.addColorStop(1, "rgba(255,90,112,.15)");
        ctx.fillStyle = gr;
        ctx.beginPath(); ctx.roundRect ? ctx.roundRect(i * (bw + gap), h - bh, bw, bh, 3 * DPR) : ctx.rect(i * (bw + gap), h - bh, bw, bh); ctx.fill();
      }
    }
  }

  const grid = $("#examGrid");
  const waves = [];
  exams.forEach((ex, i) => {
    const b = document.createElement("button");
    b.className = "exam reveal"; b.type = "button";
    b.style.transitionDelay = (i % 4) * 90 + "ms";
    b.innerHTML = `<div class="exam__top"><span>${String(i + 1).padStart(2, "0")}</span><b>${ex.tag}</b></div>
      <canvas aria-hidden="true"></canvas><h3>${ex.name}</h3><p>${ex.short}</p><span class="exam__more">Como é feito</span>`;
    grid.appendChild(b);
    const w = new Wave($("canvas", b), ex.wave);
    waves.push(w);
    b.addEventListener("click", () => openDrawer(i));
  });
  observeReveals(grid);
  const waveIO = new IntersectionObserver((es) => es.forEach((e) => {
    const w = waves.find((w) => w.c === e.target); if (w) w.on = e.isIntersecting;
  }));
  waves.forEach((w) => waveIO.observe(w.c));

  // drawer
  const drawer = $("#examDrawer");
  const drawerWave = new Wave($("#drawerWave"), "ecg");
  let drawerExam = 0;
  function openDrawer(i) {
    const ex = exams[i]; drawerExam = i;
    $("#drawerKicker").textContent = `Exame ${String(i + 1).padStart(2, "0")} · ${ex.tag}`;
    $("#drawerTitle").textContent = ex.name;
    $("#drawerLead").textContent = ex.lead;
    $("#drawerFacts").innerHTML = ex.facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("");
    drawerWave.type = ex.wave; drawerWave.t = 0;
    drawer.classList.add("is-open"); drawer.setAttribute("aria-hidden", "false");
    document.body.classList.add("is-locked");
    requestAnimationFrame(() => { drawerWave.resize(); drawerWave.on = true; });
    setTimeout(() => $(".drawer__close", drawer).focus(), 300);
  }
  function closeDrawer() {
    drawer.classList.remove("is-open"); drawer.setAttribute("aria-hidden", "true");
    drawerWave.on = false; document.body.classList.remove("is-locked");
  }
  $$("[data-close-drawer]").forEach((b) => b.addEventListener("click", closeDrawer));
  $("#drawerCta").addEventListener("click", () => { closeDrawer(); openForm({ service: "Exame", exam: exams[drawerExam].name }); });

  let wl = performance.now();
  (function waveLoop(now) {
    const dt = Math.min(.05, (now - wl) / 1000); wl = now;
    waves.forEach((w) => w.on && w.draw(dt));
    if (drawerWave.on) drawerWave.draw(dt);
    requestAnimationFrame(waveLoop);
  })(wl);
  addEventListener("resize", debounce(() => { waves.forEach((w) => w.resize()); drawerWave.resize(); }, 200));

  /* ---------- SINTA SEU PULSO ---------- */
  const pBtn = $("#pulseBtn"), pVal = $("#pulseValue"), pUnit = $("#pulseUnit"), pRes = $("#pulseResult"), rings = $("#pulseRings");
  const strip = $("#pulseStrip"), sctx = strip.getContext("2d");
  let taps = [], stripOn = false;
  const stripSize = () => fitCanvas(strip);
  stripSize();
  addEventListener("resize", debounce(stripSize, 200));
  new IntersectionObserver(([e]) => (stripOn = e.isIntersecting)).observe(strip);

  function tap() {
    const now = performance.now() / 1000;
    if (taps.length && now - taps[taps.length - 1] > 3) taps = [];
    taps.push(now);
    if (taps.length > 16) taps.shift();
    // efeitos
    pBtn.classList.remove("is-beat"); void pBtn.offsetWidth; pBtn.classList.add("is-beat");
    const r = document.createElement("i"); rings.appendChild(r); setTimeout(() => r.remove(), 1400);
    if (navigator.vibrate) navigator.vibrate(18);
    // cálculo
    const iv = [];
    for (let i = 1; i < taps.length; i++) { const d = taps[i] - taps[i - 1]; if (d > .27 && d < 2) iv.push(d); }
    if (iv.length >= 3) {
      const sorted = [...iv].sort((a, b) => a - b);
      const med = sorted[Math.floor(sorted.length / 2)];
      const good = iv.filter((d) => Math.abs(d - med) < med * .35);
      const avg = good.reduce((a, b) => a + b, 0) / good.length;
      const b = Math.round(60 / avg);
      pVal.textContent = b; pUnit.textContent = "bpm";
      if (taps.length >= 8) {
        let msg;
        if (b < 50) msg = `Estimativa: ${b} bpm. Abaixo de 60 bpm em repouso pode ser normal em pessoas muito ativas, mas vale conversar com um cardiologista, principalmente se houver cansaço ou tontura.`;
        else if (b < 60) msg = `Estimativa: ${b} bpm. Um pouco abaixo da faixa habitual (60 a 100 bpm), comum em quem pratica atividade física. Na dúvida, converse com um cardiologista.`;
        else if (b <= 100) msg = `Estimativa: ${b} bpm. Dentro da faixa habitual de repouso para adultos (60 a 100 bpm). Continue cuidando do seu ritmo.`;
        else msg = `Estimativa: ${b} bpm. Acima de 100 bpm em repouso. Se isso se repetir, ou vier com palpitação ou falta de ar, procure avaliação cardiológica.`;
        pRes.textContent = msg;
      } else pRes.textContent = `Continue tocando… ${8 - taps.length} toques para a estimativa final.`;
    } else {
      pUnit.textContent = "continue…";
      pRes.textContent = "Continue no ritmo do seu pulso.";
    }
  }
  pBtn.addEventListener("pointerdown", (e) => { e.preventDefault(); tap(); });
  pBtn.addEventListener("keydown", (e) => { if (e.code === "Space" || e.code === "Enter") { e.preventDefault(); if (!e.repeat) tap(); } });
  addEventListener("keydown", (e) => {
    if (e.code !== "Space" || e.repeat || !stripOn || document.body.classList.contains("is-locked")) return;
    if (e.target !== document.body) return;
    e.preventDefault(); tap();
  });
  $("#pulseReset").addEventListener("click", () => {
    taps = []; pVal.textContent = "--"; pUnit.textContent = "toque para começar";
    pRes.textContent = "Toque pelo menos 8 vezes para gerar uma estimativa.";
  });
  (function stripLoop() {
    if (stripOn) {
      const w = strip.width, h = strip.height, now = performance.now() / 1000, pps = 140 * DPR;
      sctx.clearRect(0, 0, w, h);
      // grade
      sctx.strokeStyle = "rgba(255,255,255,.06)"; sctx.lineWidth = 1;
      for (let x = 0; x < w; x += 18 * DPR) { sctx.beginPath(); sctx.moveTo(x, 0); sctx.lineTo(x, h); sctx.stroke(); }
      sctx.beginPath();
      const lead = .3; // segundos de atraso para desenhar a onda T
      for (let x = 0; x <= w; x++) {
        const t = now - lead - (w - x) / pps;
        let v = 0;
        for (const b of taps) { const dt = t - b; if (dt > -.3 && dt < .5) v += beatAt(dt); }
        const y = h * .66 - v * h * .5;
        x ? sctx.lineTo(x, y) : sctx.moveTo(x, y);
      }
      sctx.strokeStyle = "#FF5A70"; sctx.lineWidth = 1.8 * DPR; sctx.lineJoin = "round"; sctx.stroke();
    }
    requestAnimationFrame(stripLoop);
  })();

  /* ---------- contadores ---------- */
  const countIO = new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting) return;
    const el = e.target, end = +el.dataset.count, pre = el.dataset.prefix || "";
    const start = performance.now(), dur = 1800;
    const step = (n) => {
      const k = Math.min(1, (n - start) / dur), ease = 1 - Math.pow(1 - k, 4);
      el.textContent = pre + Math.round(end * ease);
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step); countIO.unobserve(el);
  }), { threshold: .6 });
  $$("[data-count]").forEach((el) => countIO.observe(el));

  /* ---------- lago: ondulação ---------- */
  const turb = $("#turb");
  let lakeOn = false;
  new IntersectionObserver(([e]) => (lakeOn = e.isIntersecting)).observe($(".clinic"));
  if (!reduceMotion) (function lake(now) {
    if (lakeOn) {
      const t = now / 1000;
      turb.setAttribute("baseFrequency", `${0.008 + Math.sin(t * .4) * .002} ${0.06 + Math.sin(t * .7) * .012}`);
    }
    requestAnimationFrame(lake);
  })(0);

  /* ---------- parallax ---------- */
  const plx = $$(".parallax");
  const runParallax = () => {
    plx.forEach((el) => {
      const r = el.getBoundingClientRect();
      const c = r.top + r.height / 2 - innerHeight / 2;
      el.style.transform = `translateY(${c * -(+el.dataset.speed)}px)`;
    });
  };
  if (!reduceMotion) { addEventListener("scroll", runParallax, { passive: true }); runParallax(); }

  /* ---------- equipe ---------- */
  const team = [
    ["Dra. Aline Akiko", "CRM/DF 12548 · RQE 15.792"],
    ["Dra. Benedita Machado", "CRM/DF 15049 · RQE 13.461"],
    ["Dra. Camila Lara", "CRM/DF 15852 · RQE 15.325"],
    ["Dra. Cintia Azara Reis", "CRM/DF 20007"],
    ["Dr. Diogo Kalil", "CRM/DF 14208 · RQE 11.678"],
    ["Dra. Juliana Reis Azara Henriques", "CRM/DF 15.790 · RQE 12.147"],
    ["Dr. Luiz Jean Castro Xidis", "CRM/DF"],
    ["Dr. Renan da Silva", "CRM/DF 21899 · RQE 15.400"],
    ["Dra. Vanessa Dalva Guimarães Campos", "CRM/DF 14.722 · RQE 9.397"],
    ["Dra. Alessandra de Souza Rocha", "CRM/DF 26834"],
    ["Dr. Bruno Sepulveda Reis", "CRM/DF 16.098 · RQE 11.064"],
    ["Dra. Carina Brauna Leite", "CRM/DF 26.544 · RQE 25.084"],
    ["Dr. Christian de Magalhães", "CRM/DF 26315"],
    ["Dr. Dassis Cajuba da Costa Brito Filho", "CRM/DF 18.072 · RQE 19.847"],
    ["Dra. Gabriela Borges", "CRM/DF 30584"],
    ["Dr. Marcelo Alencar Fonseca", "CRM/DF 24241 · RQE 21.673"],
  ];
  const initials = (n) => n.replace(/^(Dra?\.)\s*/, "").split(" ").filter((p) => p.length > 2).slice(0, 2).map((p) => p[0]).join("");
  $("#teamList").innerHTML = team.map(([n, r], i) =>
    `<li class="doc reveal" style="transition-delay:${(i % 2) * 80 + Math.floor(i / 2) * 40}ms"><span class="doc__mono">${initials(n)}</span><span class="doc__name">${n}</span><span class="doc__reg">${r}</span></li>`).join("");
  observeReveals($("#teamList"));

  /* ---------- convênios ---------- */
  const plans = ["Bradesco Saúde", "Unimed Nacional", "CASSI", "GEAP", "BRB Saúde", "MedSênior", "ASSEFAZ", "E-VIDA", "INAS / GDF Saúde", "Pró-Saúde Câmara", "Brasil Assistência", "Embratel", "Bombeiros (CBMDF)", "Proasa", "Proser"];
  const track = $("#plansTrack");
  track.innerHTML = [...plans, ...plans].map((p) => `<span>${p}</span>`).join("");
  const planSel = $("#fPlano");
  [...plans, "Outro convênio"].forEach((p) => planSel.insertAdjacentHTML("beforeend", `<option>${p}</option>`));

  /* ---------- aberto agora ---------- */
  (function openStatus() {
    const el = $("#openStatus"), txt = $(".status__txt", el);
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", weekday: "short", hour: "numeric", minute: "numeric", hour12: false }).formatToParts(new Date());
    const get = (t) => parts.find((p) => p.type === t).value;
    const dayMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    const d = dayMap[get("weekday")], h = (+get("hour") % 24) + (+get("minute")) / 60;
    const close = d >= 1 && d <= 5 ? 18 : d === 6 ? 12 : 0;
    const open = close && h >= 8 && h < close;
    $$(".hours tr").forEach((tr) => tr.classList.toggle("is-today", tr.dataset.days.split(",").includes(String(d))));
    if (open) { el.classList.add("is-open"); txt.textContent = `Aberto agora · até ${close}h`; }
    else {
      el.classList.add("is-closed");
      let next;
      if (d >= 1 && d <= 6 && h < 8) next = "hoje às 8h";
      else if (d >= 0 && d <= 4) next = "amanhã às 8h";
      else if (d === 5) next = "sábado às 8h";
      else next = "segunda às 8h";
      txt.textContent = `Fechado agora · abre ${next}. Deixe sua mensagem pelo WhatsApp.`;
    }
  })();

  $("#year").textContent = new Date().getFullYear();

  /* =========================================================
     FORMULÁRIO QUALIFICADOR → WHATSAPP
     ========================================================= */
  const qform = $("#qform"), form = $("#qformForm");
  const steps = $$(".qstep", form);
  const nextBtn = $("#qNext"), backBtn = $("#qBack"), err = $("#qError");
  const ecgPath = $("#qformEcg");
  const success = $("#qsuccess");
  let state, flow, idx, lastFocus, waLink = "";

  const reset = () => {
    state = { nome: "", servico: "", exames: [], pedido: false, motivo: "", pagamento: "", plano: "", periodo: "", telefone: "" };
    form.reset();
    $$(".options button", form).forEach((b) => b.classList.remove("is-selected"));
    $("#planField").hidden = true; $("#symptomAlert").hidden = true;
    success.hidden = true; qform.classList.remove("is-success");
    idx = 0; buildFlow(); showStep(0);
  };
  const buildFlow = () => { flow = [1, 2, 3, 4, 5, 6].filter((n) => n !== 3 || state.servico === "Exame"); };

  const serviceMap = {
    "Consulta cardiológica": "Consulta cardiológica", "Check-up cardiológico": "Check-up cardiológico", "Exame": "Exame",
    "Risco cirúrgico": "Risco cirúrgico", "Avaliação de arritmias": "Arritmia ou marcapasso", "Avaliação de marcapasso": "Arritmia ou marcapasso",
    "Arritmia ou marcapasso": "Arritmia ou marcapasso", "Cardiologia intervencionista": "Cirurgia cardíaca / intervencionista",
    "Consulta com cirurgia cardíaca": "Cirurgia cardíaca / intervencionista",
  };
  const selectOpt = (name, value) => {
    const group = $(`.options[data-name="${name}"]`, form);
    $$("button", group).forEach((b) => b.classList.toggle("is-selected", b.dataset.value === value));
  };

  function openForm(pre = {}) {
    lastFocus = document.activeElement;
    reset();
    if (pre.service && serviceMap[pre.service]) { state.servico = serviceMap[pre.service]; selectOpt("servico", state.servico); }
    if (pre.exam) {
      const v = { "Holter 24h": "Holter 24h", "MAPA": "MAPA", "Teste Ergométrico": "Teste ergométrico", "Doppler de Membros Superiores": "Doppler de membros superiores", "Doppler de Membros Inferiores": "Doppler de membros inferiores", "Doppler de Aorta": "Doppler de aorta", "Exame do Sono Biologix": "Exame do sono Biologix", "Bioimpedância": "Bioimpedância" }[pre.exam];
      if (v) { state.exames = [v]; $(`.options[data-name="exames"] button[data-value="${v}"]`, form)?.classList.add("is-selected"); }
    }
    if (pre.motivo) { state.motivo = pre.motivo; selectOpt("motivo", pre.motivo); $("#symptomAlert").hidden = pre.motivo !== "Sintomas"; }
    buildFlow(); showStep(0);
    qform.classList.add("is-open"); qform.setAttribute("aria-hidden", "false");
    document.body.classList.add("is-locked");
    if (mm.classList.contains("is-open")) toggleMenu(false);
    setTimeout(() => $("#fName").focus({ preventScroll: true }), 450);
  }
  window.openForm = openForm;
  function closeForm() {
    qform.classList.remove("is-open"); qform.setAttribute("aria-hidden", "true");
    document.body.classList.remove("is-locked");
    lastFocus && lastFocus.focus && lastFocus.focus({ preventScroll: true });
  }
  $$("[data-open-form]").forEach((b) => b.addEventListener("click", () => openForm({ service: b.dataset.service })));
  $$("[data-close-form]").forEach((b) => b.addEventListener("click", closeForm));
  addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (qform.classList.contains("is-open")) closeForm();
    else if (drawer.classList.contains("is-open")) closeDrawer();
    else if (mm.classList.contains("is-open")) toggleMenu(false);
  });

  function showStep(i, back = false) {
    idx = i;
    const n = flow[i];
    steps.forEach((s) => { const on = +s.dataset.step === n; s.classList.toggle("is-active", on); s.classList.toggle("is-back", on && back); });
    backBtn.disabled = i === 0;
    const last = i === flow.length - 1;
    nextBtn.innerHTML = last ? 'Enviar pelo WhatsApp <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>' : 'Continuar <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
    $("#qStepNow").textContent = i + 1; $("#qStepTotal").textContent = flow.length;
    err.textContent = "";
    $$(".hi-name", form).forEach((el) => (el.textContent = state.nome ? `${state.nome.split(" ")[0]}, ` : ""));
    if (n === 6) renderSummary();
    drawProgress(i);
    const active = steps.find((s) => +s.dataset.step === n);
    const focusable = active.querySelector("input:not([type=checkbox]), select");
    if (focusable && qform.classList.contains("is-open") && innerWidth > 900) setTimeout(() => focusable.focus({ preventScroll: true }), 300);
  }

  function drawProgress(done) {
    const total = flow.length, W = 300, seg = W / total;
    let d = "M0 25";
    for (let s = 0; s < total; s++) {
      const x = s * seg;
      if (s < done + 1) {
        const k = seg / 40;
        d += ` H${x + seg * .35} L${x + seg * .35 + 2 * k} 21 L${x + seg * .35 + 4 * k} 25 L${x + seg * .35 + 6 * k} 29 L${x + seg * .35 + 9 * k} 3 L${x + seg * .35 + 12 * k} 44 L${x + seg * .35 + 14 * k} 25 L${x + seg * .35 + 20 * k} 19 L${x + seg * .35 + 24 * k} 25`;
      } else break;
    }
    d += ` H${Math.min(W, (done + 1) * seg)}`;
    ecgPath.setAttribute("d", d);
  }

  // opções
  $$(".options", form).forEach((group) => {
    const name = group.dataset.name, multi = group.hasAttribute("data-multi");
    $$("button", group).forEach((b) => b.addEventListener("click", () => {
      const v = b.dataset.value;
      if (multi) {
        if (v === "Ainda não sei") { $$("button", group).forEach((x) => x.classList.toggle("is-selected", x === b && !b.classList.contains("is-selected"))); }
        else { $('button[data-value="Ainda não sei"]', group)?.classList.remove("is-selected"); b.classList.toggle("is-selected"); }
        state[name] = $$("button.is-selected", group).map((x) => x.dataset.value);
        return;
      }
      $$("button", group).forEach((x) => x.classList.toggle("is-selected", x === b));
      state[name] = v;
      err.textContent = "";
      if (name === "servico") { buildFlow(); $("#qStepTotal").textContent = flow.length; }
      if (name === "motivo") { $("#symptomAlert").hidden = v !== "Sintomas"; if (v === "Sintomas") return; }
      if (name === "pagamento") {
        $("#planField").hidden = v !== "Convênio";
        if (v === "Convênio") { setTimeout(() => planSel.focus(), 200); return; }
        state.plano = "";
      }
      if (name === "periodo") return;
      setTimeout(next, 380);
    }));
  });
  planSel.addEventListener("change", () => { state.plano = planSel.value; err.textContent = ""; setTimeout(next, 300); });
  $("#fPedido").addEventListener("change", (e) => (state.pedido = e.target.checked));
  $("#fName").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); next(); } });
  const phone = $("#fPhone");
  phone.addEventListener("input", () => {
    let d = phone.value.replace(/\D/g, "").slice(0, 11);
    let out = d;
    if (d.length > 2) out = `(${d.slice(0, 2)}) ${d.slice(2)}`;
    if (d.length > 7) out = `(${d.slice(0, 2)}) ${d.slice(2, d.length - 4)}-${d.slice(-4)}`;
    phone.value = out; state.telefone = out;
    renderSummary();
  });
  phone.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); next(); } });

  function validate(n) {
    switch (n) {
      case 1: state.nome = $("#fName").value.trim().replace(/\s+/g, " ");
        return state.nome.length >= 2 || "Conte pra gente como podemos te chamar.";
      case 2: return !!state.servico || "Escolha uma opção para continuar.";
      case 3: return state.exames.length > 0 || "Marque ao menos um exame (ou “Ainda não sei”).";
      case 4: return !!state.motivo || "Escolha o que mais se aproxima do seu momento.";
      case 5: if (!state.pagamento) return "Selecione convênio ou particular.";
        if (state.pagamento === "Convênio" && !state.plano) return "Selecione seu convênio.";
        return true;
      case 6: if (!state.periodo) return "Escolha o melhor período.";
        return phone.value.replace(/\D/g, "").length >= 10 || "Informe um WhatsApp válido com DDD.";
    }
    return true;
  }
  function next() {
    const n = flow[idx], ok = validate(n);
    if (ok !== true) { err.textContent = ok; err.classList.remove("shake"); void err.offsetWidth; err.classList.add("shake"); return; }
    if (idx < flow.length - 1) showStep(idx + 1);
    else submit();
  }
  nextBtn.addEventListener("click", next);
  backBtn.addEventListener("click", () => idx > 0 && showStep(idx - 1, true));

  function renderSummary() {
    const rows = [
      ["Procura", state.servico === "Exame" ? `Exame: ${state.exames.join(", ")}` : state.servico],
      ["Motivo", state.motivo],
      ["Atendimento", state.pagamento === "Convênio" ? `Convênio · ${state.plano}` : state.pagamento],
    ].filter((r) => r[1]);
    $("#summary").innerHTML = rows.map(([k, v]) => `<span><b>${k}:</b> ${escapeHtml(v)}</span>`).join("");
  }

  function buildMessage() {
    const lines = [
      "Olá, Cardiolago! Vim pelo site e gostaria de agendar um atendimento.",
      "",
      `*Nome:* ${state.nome}`,
      `*Procuro:* ${state.servico === "Exame" ? "Exame" : state.servico}`,
    ];
    if (state.servico === "Exame") {
      lines.push(`*Exame(s):* ${state.exames.join(", ")}`);
      lines.push(`*Pedido médico:* ${state.pedido ? "Sim, já tenho" : "Ainda não"}`);
    }
    lines.push(`*Motivo:* ${state.motivo}`);
    lines.push(`*Atendimento:* ${state.pagamento === "Convênio" ? `Convênio (${state.plano})` : "Particular"}`);
    lines.push(`*Melhor período:* ${state.periodo}`);
    lines.push(`*WhatsApp:* ${state.telefone}`);
    lines.push("", "Aguardo o retorno. Obrigado(a)!");
    return lines.join("\n");
  }

  function submit() {
    waLink = `https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(buildMessage())}`;
    $("#waAgain").href = waLink;
    $("#sName").textContent = state.nome.split(" ")[0];
    steps.forEach((s) => s.classList.remove("is-active"));
    success.hidden = false; qform.classList.add("is-success");
    drawProgress(flow.length - 1);
    $("#qStepNow").textContent = "✓";
    // reinicia a animação do check
    $$(".qs-circle, .qs-check", success).forEach((el) => { el.style.animation = "none"; void el.getBoundingClientRect(); el.style.animation = ""; });
    window.open(waLink, "_blank", "noopener");
  }
  $("#qRestart").addEventListener("click", () => { reset(); setTimeout(() => $("#fName").focus(), 200); });

  // focus trap simples
  qform.addEventListener("keydown", (e) => {
    if (e.key !== "Tab") return;
    const f = $$("button:not([disabled]), input, select, a[href]", $(".qform__dialog")).filter((el) => el.offsetParent !== null);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });

  reset();

  /* ---------- utils ---------- */
  function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
  function escapeHtml(s) { return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
})();
