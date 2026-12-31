(function () {
  'use strict';

  const React = PluginApi.React;
  const h = React.createElement;
  const Fragment = React.Fragment;
  const useState = React.useState;
  const useEffect = React.useEffect;
  const useRef = React.useRef;
  const useMemo = React.useMemo;
  const useCallback = React.useCallback;
  const lib = PluginApi.libraries ?? {};

  async function gql(query, variables = {}) {
    const url = new URL("graphql", document.baseURI).toString();
    const res = await fetch(url, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query, variables })
    });
    if (!res.ok) throw new Error(`GraphQL request failed (${res.status})`);
    const json = await res.json();
    if (json.errors?.length) {
      throw new Error(json.errors.map((e) => e.message).join("; "));
    }
    return json.data;
  }
  const FIND_GALLERIES = `
  query KbgGalleries($filter: FindFilterType, $gf: GalleryFilterType) {
    findGalleries(filter: $filter, gallery_filter: $gf) {
      count
      galleries {
        id
        title
        created_at
        image_count
        rating100
        paths { cover }
        files { path }
        folder { path }
      }
    }
  }
`;
  async function fetchGalleries(q) {
    const gf = q.performerId ? { performers: { value: [q.performerId], modifier: "INCLUDES" } } : void 0;
    const data = await gql(FIND_GALLERIES, {
      filter: {
        per_page: q.perPage,
        page: q.page ?? 1,
        sort: q.sort ?? "created_at",
        direction: "DESC"
      },
      gf
    });
    return data.findGalleries;
  }
  const fetchRecentGalleries = (perPage = 60) => fetchGalleries({ perPage, sort: "created_at" });
  async function fetchTopRatedGalleries(perPage = 20) {
    const page = await fetchGalleries({ perPage, sort: "rating" });
    return page.galleries.filter((g) => (g.rating100 ?? 0) > 0);
  }
  const PLAYED_SCENES = `
  query KbgPlayedScenes($perPage: Int!) {
    findScenes(filter: { per_page: $perPage, sort: "last_played_at", direction: DESC }) {
      scenes {
        last_played_at
        performers { id name image_path gallery_count }
      }
    }
  }
`;
  async function fetchRecentlyPlayedPerformers(limit = 5) {
    const data = await gql(PLAYED_SCENES, { perPage: 200 });
    const seen = /* @__PURE__ */ new Set();
    const result = [];
    for (const scene of data.findScenes.scenes) {
      if (!scene.last_played_at) break;
      for (const p of scene.performers) {
        if (seen.has(p.id)) continue;
        seen.add(p.id);
        if (p.gallery_count > 0) result.push(p);
        if (result.length >= limit) return result;
      }
    }
    return result;
  }
  async function fetchPerformer(id) {
    const data = await gql(
      `query KbgPerformer($id: ID!) { findPerformer(id: $id) { id name image_path gallery_count } }`,
      { id }
    );
    return data.findPerformer;
  }
  const GALLERY_IMAGES = `
  query KbgGalleryImages($id: ID!) {
    findImages(
      filter: { per_page: -1, sort: "path", direction: ASC }
      image_filter: { galleries: { value: [$id], modifier: INCLUDES_ALL } }
    ) {
      images { id paths { image } }
    }
  }
`;
  async function fetchGalleryImages(galleryId) {
    const data = await gql(GALLERY_IMAGES, { id: galleryId });
    return data.findImages.images.map((i) => ({ id: i.id, url: i.paths.image }));
  }
  async function fetchStashHandyKey() {
    const data = await gql(
      `query KbgHandyKey { configuration { interface { handyKey } } }`
    );
    return data.configuration.interface.handyKey ?? "";
  }
  const PICKER_SORTS = [
    { id: "newest_scene", label: "Newest scene", kind: "scenes", sort: "created_at" },
    { id: "recently_played", label: "Recently played", kind: "scenes", sort: "last_played_at" },
    { id: "o_counter", label: "Most O", kind: "performers", sort: "o_counter", direction: "DESC" },
    { id: "rating", label: "Highest rated", kind: "performers", sort: "rating", direction: "DESC" },
    { id: "youngest", label: "Youngest", kind: "performers", sort: "birthdate", direction: "DESC" },
    { id: "galleries", label: "Most galleries", kind: "performers", sort: "galleries_count", direction: "DESC" },
    { id: "name", label: "Name A\u2013Z", kind: "performers", sort: "name", direction: "ASC" }
  ];
  const newCursor = () => ({ page: 0, seen: /* @__PURE__ */ new Set(), done: false });
  const PERFORMER_FIELDS = "id name image_path gender gallery_count birthdate";
  const BATCH = 40;
  async function sceneBatch(sort, cur) {
    cur.page++;
    const data = await gql(
      `query KbgPickerScenes($filter: FindFilterType) {
       findScenes(filter: $filter) { scenes { last_played_at performers { ${PERFORMER_FIELDS} } } }
     }`,
      { filter: { per_page: BATCH, page: cur.page, sort: sort.sort, direction: "DESC" } }
    );
    const scenes = data.findScenes.scenes;
    if (scenes.length < BATCH) cur.done = true;
    const out = [];
    for (const sc of scenes) {
      if (sort.id === "recently_played" && !sc.last_played_at) {
        cur.done = true;
        break;
      }
      out.push(...sc.performers);
    }
    return out;
  }
  async function performerBatch(sort, cur) {
    cur.page++;
    const query = (withFilter) => gql(
      `query KbgPickerPerformers($filter: FindFilterType, $pf: PerformerFilterType) {
         findPerformers(filter: $filter, performer_filter: $pf) { performers { ${PERFORMER_FIELDS} } }
       }`,
      {
        filter: { per_page: BATCH, page: cur.page, sort: sort.sort, direction: sort.direction ?? "DESC" },
        pf: withFilter ? { gallery_count: { value: 0, modifier: "GREATER_THAN" } } : void 0
      }
    );
    let data;
    try {
      data = await query(true);
    } catch {
      data = await query(false);
    }
    const list = data.findPerformers.performers;
    if (list.length < BATCH) cur.done = true;
    return list;
  }
  async function fetchPickerPerformers(sortId, hideMale, cur, want = 20) {
    const sort = PICKER_SORTS.find((s) => s.id === sortId) ?? PICKER_SORTS[0];
    const out = [];
    let loops = 0;
    while (out.length < want && !cur.done && loops++ < 8) {
      const batch = sort.kind === "scenes" ? await sceneBatch(sort, cur) : await performerBatch(sort, cur);
      for (const p of batch) {
        if (cur.seen.has(p.id)) continue;
        cur.seen.add(p.id);
        if (p.gallery_count <= 0) continue;
        if (hideMale && p.gender === "MALE") continue;
        out.push(p);
      }
    }
    return out;
  }

  const base = (p) => p ? p.split(/[\\/]/).filter(Boolean).pop() : void 0;
  function galleryTitle(g) {
    return g.title || base(g.files[0]?.path) || base(g.folder?.path) || `Gallery ${g.id}`;
  }

  const ROUTE = "/plugin/ken-burns-galleries";
  function AppLink(props) {
    const RouterLink = lib.ReactRouterDOM?.Link;
    return RouterLink ? /* @__PURE__ */ h(RouterLink, { to: props.to, className: props.className }, props.children) : /* @__PURE__ */ h("a", { href: props.to, className: props.className }, props.children);
  }
  function GalleryCard({ gallery: g, onOpen }) {
    return /* @__PURE__ */ h("button", { className: "kbg-card", onClick: () => onOpen(g) }, /* @__PURE__ */ h("div", { className: "kbg-thumb" }, /* @__PURE__ */ h("img", { src: g.paths.cover, loading: "lazy", alt: "" }), /* @__PURE__ */ h("span", { className: "kbg-badge" }, g.image_count), g.rating100 ? /* @__PURE__ */ h("span", { className: "kbg-rating" }, "\u2605 ", (g.rating100 / 20).toFixed(1)) : null), /* @__PURE__ */ h("div", { className: "kbg-card-title" }, galleryTitle(g)), /* @__PURE__ */ h("div", { className: "kbg-card-date" }, new Date(g.created_at).toLocaleDateString()));
  }
  function Section({ title, avatar, viewAllTo, children }) {
    return /* @__PURE__ */ h("section", { className: "kbg-section" }, /* @__PURE__ */ h("div", { className: "kbg-section-head" }, avatar ? /* @__PURE__ */ h("img", { className: "kbg-avatar", src: avatar, alt: "" }) : null, /* @__PURE__ */ h("h3", null, title), viewAllTo ? /* @__PURE__ */ h(AppLink, { to: viewAllTo, className: "kbg-viewall" }, "View all \u2192") : null), children);
  }

  const PREF_KEY = "kbg:picker";
  const firstName = (name) => name.trim().split(/\s+/)[0] || name;
  function loadPrefs() {
    try {
      const p = JSON.parse(localStorage.getItem(PREF_KEY) || "{}");
      return { sortId: PICKER_SORTS.some((s) => s.id === p.sortId) ? p.sortId : PICKER_SORTS[0].id, hideMale: !!p.hideMale };
    } catch {
      return { sortId: PICKER_SORTS[0].id, hideMale: false };
    }
  }
  function PerformerPicker() {
    const initial = useRef(loadPrefs()).current;
    const [sortId, setSortId] = useState(initial.sortId);
    const [hideMale, setHideMale] = useState(initial.hideMale);
    const [items, setItems] = useState([]);
    const [done, setDone] = useState(false);
    const [error, setError] = useState(null);
    const cursor = useRef(newCursor());
    const generation = useRef(0);
    const busy = useRef(false);
    const scroller = useRef(null);
    const sentinel = useRef(null);
    const loadMore = useCallback(async () => {
      if (busy.current || cursor.current.done) return;
      busy.current = true;
      const gen = generation.current;
      try {
        const batch = await fetchPickerPerformers(sortId, hideMale, cursor.current);
        if (gen !== generation.current) return;
        setItems((prev) => [...prev, ...batch]);
        setDone(cursor.current.done);
        setError(null);
      } catch (e) {
        if (gen === generation.current) {
          setError(String(e?.message ?? e));
          setDone(true);
        }
      } finally {
        busy.current = false;
      }
    }, [sortId, hideMale]);
    useEffect(() => {
      generation.current++;
      busy.current = false;
      cursor.current = newCursor();
      setItems([]);
      setDone(false);
      setError(null);
      try {
        localStorage.setItem(PREF_KEY, JSON.stringify({ sortId, hideMale }));
      } catch {
      }
      loadMore();
    }, [sortId, hideMale]);
    useEffect(() => {
      const el = sentinel.current;
      if (!el || done || typeof IntersectionObserver === "undefined") return;
      const io = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) loadMore();
        },
        { root: scroller.current, rootMargin: "120px" }
      );
      io.observe(el);
      return () => io.disconnect();
    }, [loadMore, items.length, done]);
    return /* @__PURE__ */ h("div", { className: "kbg-picker" }, /* @__PURE__ */ h("div", { className: "kbg-perf-scroll", ref: scroller }, /* @__PURE__ */ h("div", { className: "kbg-perf-grid" }, items.map((p) => /* @__PURE__ */ h(AppLink, { key: p.id, to: `${ROUTE}?performer=${p.id}`, className: "kbg-perf" }, /* @__PURE__ */ h("img", { src: p.image_path ?? "", alt: "", loading: "lazy" }), /* @__PURE__ */ h("span", null, firstName(p.name))))), !done && /* @__PURE__ */ h("div", { ref: sentinel, className: "kbg-perf-more" }, "Loading\u2026"), done && !items.length && !error && /* @__PURE__ */ h("p", { className: "kbg-note" }, "No performers with galleries found."), error && /* @__PURE__ */ h("p", { className: "kbg-error" }, error)), /* @__PURE__ */ h("div", { className: "kbg-picker-controls" }, /* @__PURE__ */ h("label", null, "Sort by", /* @__PURE__ */ h("select", { value: sortId, onChange: (e) => setSortId(e.target.value) }, PICKER_SORTS.map((s) => /* @__PURE__ */ h("option", { key: s.id, value: s.id }, s.label)))), /* @__PURE__ */ h("label", null, "Show", /* @__PURE__ */ h("select", { value: hideMale ? "nomen" : "all", onChange: (e) => setHideMale(e.target.value === "nomen") }, /* @__PURE__ */ h("option", { value: "all" }, "Everyone"), /* @__PURE__ */ h("option", { value: "nomen" }, "Hide men")))));
  }

  function Range({ label, value, min, max, step = 1, unit = "", onChange }) {
    return /* @__PURE__ */ h("label", { className: "kbg-set-row" }, /* @__PURE__ */ h("span", null, label), /* @__PURE__ */ h(
      "input",
      {
        type: "range",
        min,
        max,
        step,
        value,
        onChange: (e) => onChange(Number(e.target.value))
      }
    ), /* @__PURE__ */ h("b", null, Number.isInteger(step) ? value : value.toFixed(2), unit));
  }
  function Check({ label, checked, onChange }) {
    return /* @__PURE__ */ h("label", { className: "kbg-set-row kbg-set-check" }, /* @__PURE__ */ h("input", { type: "checkbox", checked, onChange: (e) => onChange(e.target.checked) }), /* @__PURE__ */ h("span", null, label));
  }
  function Select({ label, value, options, onChange }) {
    return /* @__PURE__ */ h("label", { className: "kbg-set-row" }, /* @__PURE__ */ h("span", null, label), /* @__PURE__ */ h("select", { value, onChange: (e) => onChange(e.target.value) }, options.map((o) => /* @__PURE__ */ h("option", { key: o.value, value: o.value }, o.label))));
  }
  function TextField(props) {
    return /* @__PURE__ */ h("label", { className: "kbg-set-row" }, /* @__PURE__ */ h("span", null, props.label), /* @__PURE__ */ h(
      "input",
      {
        type: props.type ?? "text",
        value: props.value,
        placeholder: props.placeholder,
        autoComplete: "off",
        spellCheck: false,
        className: "kbg-text",
        onChange: (e) => props.onChange(e.target.value)
      }
    ));
  }

  const newId = () => crypto.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36);
  const sine = (n) => Array.from({ length: n + 1 }, (_, i) => ({ x: i / n, y: (1 - Math.cos(2 * Math.PI * i / n)) / 2 }));
  const PRESETS = [
    { name: "Sine", smooth: true, points: sine(8) },
    { name: "Triangle", smooth: false, points: [{ x: 0, y: 0 }, { x: 0.5, y: 1 }, { x: 1, y: 0 }] },
    { name: "Slow up, fast down", smooth: false, points: [{ x: 0, y: 0 }, { x: 0.85, y: 1 }, { x: 1, y: 0 }] },
    {
      name: "Double tap",
      smooth: false,
      points: [{ x: 0, y: 0 }, { x: 0.15, y: 1 }, { x: 0.3, y: 0.3 }, { x: 0.45, y: 1 }, { x: 0.65, y: 0 }, { x: 1, y: 0 }]
    },
    { name: "Plateau", smooth: true, points: [{ x: 0, y: 0 }, { x: 0.3, y: 1 }, { x: 0.7, y: 1 }, { x: 1, y: 0 }] },
    {
      name: "Flutter",
      smooth: true,
      points: [{ x: 0, y: 0.35 }, { x: 0.125, y: 0.7 }, { x: 0.25, y: 0.35 }, { x: 0.375, y: 0.7 }, { x: 0.5, y: 0.35 }, { x: 0.75, y: 1 }, { x: 1, y: 0.35 }]
    }
  ];
  const makePattern = (preset = PRESETS[0]) => ({
    id: newId(),
    name: preset.name,
    smooth: preset.smooth,
    points: preset.points.map((p) => ({ ...p }))
  });
  function makeEval(points, smooth) {
    const n = points.length;
    if (n === 0) return () => 0;
    if (n === 1) return () => points[0].y;
    const dx = [], m = [];
    for (let i = 0; i < n - 1; i++) {
      dx.push(Math.max(1e-6, points[i + 1].x - points[i].x));
      m.push((points[i + 1].y - points[i].y) / dx[i]);
    }
    const tan = new Array(n).fill(0);
    if (smooth) {
      tan[0] = m[0];
      tan[n - 1] = m[n - 2];
      for (let i = 1; i < n - 1; i++) tan[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
      for (let i = 0; i < n - 1; i++) {
        if (m[i] === 0) {
          tan[i] = 0;
          tan[i + 1] = 0;
          continue;
        }
        const a = tan[i] / m[i], b = tan[i + 1] / m[i];
        const s = a * a + b * b;
        if (s > 9) {
          const k = 3 / Math.sqrt(s);
          tan[i] = k * a * m[i];
          tan[i + 1] = k * b * m[i];
        }
      }
    }
    return (x) => {
      if (x <= points[0].x) return points[0].y;
      if (x >= points[n - 1].x) return points[n - 1].y;
      let i = 0;
      while (i < n - 2 && x > points[i + 1].x) i++;
      const t = (x - points[i].x) / dx[i];
      if (!smooth) return points[i].y + t * (points[i + 1].y - points[i].y);
      const t2 = t * t, t3 = t2 * t;
      const y = (2 * t3 - 3 * t2 + 1) * points[i].y + (t3 - 2 * t2 + t) * dx[i] * tan[i] + (-2 * t3 + 3 * t2) * points[i + 1].y + (t3 - t2) * dx[i] * tan[i + 1];
      return Math.min(1, Math.max(0, y));
    };
  }
  function maxSlope(p) {
    const f = makeEval(p.points, p.smooth);
    const N = 400;
    let best = 0;
    let prev = f(0);
    for (let i = 1; i <= N; i++) {
      const y = f(i / N);
      best = Math.max(best, Math.abs(y - prev) * N);
      prev = y;
    }
    return best;
  }
  function minCycleMs(p, rangePct, maxSpeed) {
    if (maxSpeed <= 0) return 0;
    return maxSlope(p) * rangePct * 1e3 / maxSpeed;
  }
  function buildPoints(p, o) {
    const f = makeEval(p.points, p.smooth);
    const cycles = Math.max(1, Math.ceil(o.windowMs / o.cycleMs));
    let xs;
    if (p.smooth) {
      const perCycle = Math.max(8, Math.min(20, Math.floor(300 / cycles)));
      xs = Array.from({ length: perCycle }, (_, i) => i / perCycle);
    } else {
      xs = p.points.slice(0, -1).map((q) => q.x);
    }
    const out = [];
    const pos = (y) => Math.round(o.minPct + y * (o.maxPct - o.minPct));
    let last = -1;
    const push = (t, y) => {
      const tt = Math.round(t);
      if (tt <= last) return;
      last = tt;
      const x = pos(y);
      out.push({ t: tt, x });
    };
    for (let c = 0; c < cycles; c++) {
      for (const x of xs) {
        const t = o.startMs + (c + x) * o.cycleMs;
        if (t > o.startMs + o.windowMs + o.cycleMs) break;
        push(t, f(x));
      }
    }
    push(o.startMs + cycles * o.cycleMs, f(1));
    return out;
  }

  const W = 560, H = 220, PAD = 16;
  const X = (x) => PAD + x * (W - 2 * PAD);
  const Y = (y) => H - PAD - y * (H - 2 * PAD);
  const unX = (px) => (px - PAD) / (W - 2 * PAD);
  const unY = (py) => (H - PAD - py) / (H - 2 * PAD);
  const clamp$1 = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const MIN_GAP = 0.015;
  function CurveEditor({ pattern, cycleMs, onChange }) {
    const canvas = useRef(null);
    const latest = useRef(pattern);
    latest.current = pattern;
    const drag = useRef(null);
    const [hover, setHover] = useState(false);
    useEffect(() => {
      let raf = 0;
      const draw = (now) => {
        const c = canvas.current;
        if (c) {
          const ctx = c.getContext("2d");
          const p = latest.current;
          ctx.clearRect(0, 0, W, H);
          ctx.fillStyle = "#17212a";
          ctx.fillRect(0, 0, W, H);
          ctx.strokeStyle = "rgba(255,255,255,.08)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          for (let i = 0; i <= 4; i++) {
            ctx.moveTo(X(i / 4), Y(0));
            ctx.lineTo(X(i / 4), Y(1));
            ctx.moveTo(X(0), Y(i / 4));
            ctx.lineTo(X(1), Y(i / 4));
          }
          ctx.stroke();
          const f = makeEval(p.points, p.smooth);
          ctx.strokeStyle = "#4fc3f7";
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          for (let i = 0; i <= 200; i++) {
            const x = i / 200;
            i ? ctx.lineTo(X(x), Y(f(x))) : ctx.moveTo(X(x), Y(f(x)));
          }
          ctx.stroke();
          const ph = now % cycleMs / cycleMs;
          ctx.strokeStyle = "rgba(255,255,255,.25)";
          ctx.beginPath();
          ctx.moveTo(X(ph), Y(0));
          ctx.lineTo(X(ph), Y(1));
          ctx.stroke();
          ctx.fillStyle = "#fff";
          ctx.beginPath();
          ctx.arc(X(ph), Y(f(ph)), 5, 0, Math.PI * 2);
          ctx.fill();
          for (const q of p.points) {
            ctx.fillStyle = "#ffb74d";
            ctx.strokeStyle = "#000";
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(X(q.x), Y(q.y), 7, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
        }
        raf = requestAnimationFrame(draw);
      };
      raf = requestAnimationFrame(draw);
      return () => cancelAnimationFrame(raf);
    }, [cycleMs]);
    const toLocal = (e) => {
      const r = canvas.current.getBoundingClientRect();
      return { px: (e.clientX - r.left) / r.width * W, py: (e.clientY - r.top) / r.height * H };
    };
    const hit = (px, py) => {
      const pts = latest.current.points;
      let best = -1, bd = 14 * 14;
      pts.forEach((q, i) => {
        const d = (X(q.x) - px) ** 2 + (Y(q.y) - py) ** 2;
        if (d < bd) {
          bd = d;
          best = i;
        }
      });
      return best;
    };
    const emit = (points) => onChange({ ...latest.current, points });
    const removeAt = (i) => {
      const pts = latest.current.points;
      if (i <= 0 || i >= pts.length - 1) return;
      emit(pts.filter((_, k) => k !== i));
    };
    const onDown = (e) => {
      const { px, py } = toLocal(e);
      const i = hit(px, py);
      if (i >= 0 && e.altKey) {
        removeAt(i);
        return;
      }
      if (i < 0) return;
      drag.current = i;
      canvas.current.setPointerCapture(e.pointerId);
    };
    const onMove = (e) => {
      const i = drag.current;
      if (i === null) return;
      const { px, py } = toLocal(e);
      const pts = latest.current.points.map((q) => ({ ...q }));
      const y = clamp$1(unY(py), 0, 1);
      const last = pts.length - 1;
      if (i === 0 || i === last) {
        pts[0].y = y;
        pts[last].y = y;
      } else {
        pts[i].x = clamp$1(unX(px), pts[i - 1].x + MIN_GAP, pts[i + 1].x - MIN_GAP);
        pts[i].y = y;
      }
      emit(pts);
    };
    const onUp = () => {
      drag.current = null;
    };
    const onDouble = (e) => {
      const { px, py } = toLocal(e);
      const i = hit(px, py);
      if (i >= 0) {
        removeAt(i);
        return;
      }
      const x = clamp$1(unX(px), MIN_GAP, 1 - MIN_GAP);
      const pts = latest.current.points;
      if (pts.some((q) => Math.abs(q.x - x) < MIN_GAP)) return;
      emit([...pts, { x, y: clamp$1(unY(py), 0, 1) }].sort((a, b) => a.x - b.x));
    };
    return /* @__PURE__ */ h(
      "canvas",
      {
        ref: canvas,
        width: W,
        height: H,
        className: "kbg-curve",
        style: { cursor: hover ? "grab" : "crosshair" },
        onPointerDown: onDown,
        onPointerMove: (e) => {
          onMove(e);
          if (drag.current === null) {
            const { px, py } = toLocal(e);
            setHover(hit(px, py) >= 0);
          }
        },
        onPointerUp: onUp,
        onPointerCancel: onUp,
        onDoubleClick: onDouble,
        onContextMenu: (e) => e.preventDefault()
      }
    );
  }

  const faceDetectionAvailable = () => "FaceDetector" in window;
  function sampleColors(img) {
    const W = 32, H = 32;
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, W, H);
    const d = ctx.getImageData(0, 0, W, H).data;
    const region = (x0, y0, x1, y1) => {
      let r = 0, g = 0, b = 0, ws = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = (y * W + x) * 4;
          const R = d[i], G = d[i + 1], B = d[i + 2];
          const mx = Math.max(R, G, B), mn = Math.min(R, G, B);
          const w = 0.15 + (mx ? (mx - mn) / mx : 0);
          r += R * w;
          g += G * w;
          b += B * w;
          ws += w;
        }
      }
      return [r / ws, g / ws, b / ws];
    };
    return {
      top: region(0, 0, W, 8),
      bottom: region(0, H - 8, W, H),
      left: region(0, 0, 8, H),
      right: region(W - 8, 0, W, H)
    };
  }
  async function detectFocus(img) {
    const FD = window.FaceDetector;
    if (!FD) return null;
    try {
      const faces = await new FD({ fastMode: true, maxDetectedFaces: 5 }).detect(img);
      if (!faces?.length) return null;
      const area = (f2) => f2.boundingBox.width * f2.boundingBox.height;
      const f = faces.reduce((a, b) => area(a) >= area(b) ? a : b);
      const bb = f.boundingBox;
      return {
        x: (bb.x + bb.width / 2) / img.naturalWidth,
        y: (bb.y + bb.height / 2) / img.naturalHeight
      };
    } catch {
      return null;
    }
  }
  const cache = /* @__PURE__ */ new Map();
  function loadInfo(url, wantFocus) {
    const key = url + (wantFocus ? "#f" : "");
    let p = cache.get(key);
    if (!p) {
      p = new Promise((resolve) => {
        const img = new Image();
        img.decoding = "async";
        img.onload = async () => {
          let colors = null;
          try {
            colors = sampleColors(img);
          } catch {
          }
          const focus = wantFocus ? await detectFocus(img) : null;
          resolve({ dim: { w: img.naturalWidth, h: img.naturalHeight }, colors, focus });
        };
        img.onerror = () => resolve({ dim: null, colors: null, focus: null });
        img.src = url;
      });
      cache.set(key, p);
      if (cache.size > 40) cache.delete(cache.keys().next().value);
    }
    return p;
  }
  function isFinishing(pos, total, s) {
    if (!s.finishing.enabled || total < 2) return false;
    const count = Math.max(1, Math.round(total * s.finishing.percent / 100));
    return pos >= total - count;
  }
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  function chooseFit(o, dim) {
    if (o.fit !== "auto") return o.fit;
    if (!dim) return "contain";
    const ratio = dim.w / dim.h / (window.innerWidth / window.innerHeight);
    return ratio > 0.75 && ratio < 1.33 ? "cover" : "contain";
  }
  function backgroundFor(s, colors, fit, dim) {
    if (s.background !== "color" || !colors) return "#000";
    const k = s.bgBrightness / 100;
    const css = (c) => `rgb(${Math.round(c[0] * k)},${Math.round(c[1] * k)},${Math.round(c[2] * k)})`;
    const sideBars = fit === "contain" && !!dim && dim.w / dim.h < window.innerWidth / window.innerHeight;
    return sideBars ? `linear-gradient(to right, ${css(colors.left)}, ${css(colors.right)})` : `linear-gradient(to bottom, ${css(colors.top)}, ${css(colors.bottom)})`;
  }
  function makeKb(o, fit, zoomOutChance, dim, focus) {
    const scrAspect = window.innerWidth / window.innerHeight;
    const tilt = o.tilt * Math.PI / 180;
    const rf = fit === "cover" && o.tilt > 0 ? Math.cos(tilt) + Math.sin(tilt) * Math.max(scrAspect, 1 / scrAspect) : 1;
    const lo = Math.max(1, o.zoomMin);
    const hi = Math.max(lo, o.zoomMax);
    const far = hi > lo ? rand(lo + (hi - lo) * 0.6, hi) : lo;
    const zoomIn = focus ? true : Math.random() * 100 >= zoomOutChance;
    const s0 = (zoomIn ? lo : far) * rf;
    const s1 = (zoomIn ? far : lo) * rf;
    const edge = (s) => (s - 1) / 2 * 100;
    const pan = (s) => edge(s) * (o.pan / 100);
    const r = () => rand(-1, 1);
    let x0 = r() * pan(s0), y0 = r() * pan(s0);
    let x1 = r() * pan(s1), y1 = r() * pan(s1);
    if (focus && dim) {
      const ia = dim.w / dim.h;
      let wFrac = 1, hFrac = 1;
      if (fit === "contain") {
        if (ia > scrAspect) hFrac = scrAspect / ia;
        else wFrac = ia / scrAspect;
      } else if (ia > scrAspect) wFrac = ia / scrAspect;
      else hFrac = scrAspect / ia;
      const dx = (focus.x - 0.5) * 100 * wFrac;
      const dy = (focus.y - 0.5) * 100 * hFrac;
      x1 = clamp(-s1 * dx, -edge(s1), edge(s1));
      y1 = clamp(-s1 * dy, -edge(s1), edge(s1));
      x0 *= 0.3;
      y0 *= 0.3;
    }
    const t = () => rand(-o.tilt, o.tilt);
    return { s0, s1, x0, y0, x1, y1, r0: t(), r1: t() };
  }
  function buildSlide(serial, pos, total, url, info, s) {
    const dim = info.dim;
    const o = dim && dim.h > dim.w ? s.portrait : s.landscape;
    const fit = chooseFit(o, dim);
    const focus = s.faceZoom ? info.focus : null;
    const finishing = isFinishing(pos, total, s);
    return {
      serial,
      pos,
      url,
      fit,
      finishing,
      seconds: finishing ? s.finishing.duration : s.duration,
      kb: makeKb(o, fit, s.zoomOutChance, dim, focus),
      bg: backgroundFor(s, info.colors, fit, dim),
      blur: s.background === "blur"
    };
  }

  const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
  function mergeDeep(base, over) {
    if (!isObj(base) || !isObj(over)) return over === void 0 ? base : over;
    const out = { ...base };
    for (const k of Object.keys(over)) {
      out[k] = isObj(base[k]) ? mergeDeep(base[k], over[k]) : over[k];
    }
    return out;
  }
  function createStore(key, defaults) {
    const clone = () => JSON.parse(JSON.stringify(defaults));
    let state;
    try {
      const raw = localStorage.getItem(key);
      state = raw ? mergeDeep(clone(), JSON.parse(raw)) : clone();
    } catch {
      state = clone();
    }
    const listeners = /* @__PURE__ */ new Set();
    const api = {
      get: () => state,
      update(fn) {
        state = fn(state);
        try {
          localStorage.setItem(key, JSON.stringify(state));
        } catch {
        }
        listeners.forEach((l) => l());
      },
      patch(p) {
        api.update((s) => ({ ...s, ...p }));
      },
      reset() {
        api.update(() => clone());
      },
      subscribe(fn) {
        listeners.add(fn);
        return () => {
          listeners.delete(fn);
        };
      },
      use() {
        const [s, setS] = useState(state);
        useEffect(() => {
          setS(state);
          return api.subscribe(() => setS(state));
        }, []);
        return s;
      }
    };
    return api;
  }

  const DEFAULT_SETTINGS = {
    duration: 8,
    effect: "kenburns",
    shuffle: false,
    zoomOutChance: 50,
    landscape: { zoomMin: 1.05, zoomMax: 1.22, pan: 70, tilt: 0, fit: "auto" },
    portrait: { zoomMin: 1, zoomMax: 1.15, pan: 50, tilt: 0, fit: "auto" },
    background: "color",
    bgBrightness: 55,
    faceZoom: false,
    finishing: { enabled: false, percent: 15, duration: 5 }
  };
  const settingsStore = createStore("kbg:settings", DEFAULT_SETTINGS);

  const firstPatterns = [0, 1, 3, 2].map((i) => makePattern(PRESETS[i]));
  const DEFAULT_HANDY = {
    enabled: false,
    appId: "",
    connectionKey: "",
    apiBase: "https://www.handyfeeling.com/api/handy-rest/v3",
    rangeMin: 20,
    rangeMax: 80,
    maxSpeed: 200,
    cyclesPerSlide: 4,
    latencyMs: 900,
    mode: "fixed",
    every: 10,
    activeId: firstPatterns[0].id,
    patterns: firstPatterns,
    finishPatternId: "",
    finishCycles: 0
  };
  const handySettings = createStore("kbg:handy", DEFAULT_HANDY);

  const FADE_MS = 1500;

  class HandyApi {
    constructor(base, appId, key) {
      this.base = base;
      this.appId = appId;
      this.key = key;
      this.offset = 0;
      this.base = base.replace(/\/+$/, "");
    }
    async req(path, method = "GET", body, keepalive = false) {
      const headers = {
        "X-Connection-Key": this.key,
        Accept: "application/json"
      };
      if (this.appId) headers.Authorization = `Bearer ${this.appId}`;
      if (body !== void 0) headers["Content-Type"] = "application/json";
      const res = await fetch(this.base + path, {
        method,
        headers,
        body: body === void 0 ? void 0 : JSON.stringify(body),
        keepalive
      });
      let data = null;
      let text = "";
      try {
        text = await res.text();
        data = text ? JSON.parse(text) : null;
      } catch {
      }
      if (!res.ok || data?.error) {
        const e = data?.error;
        const detail = e ? `${e.name ?? "Error"}: ${e.message ?? e.code ?? ""}`.trim() : text.slice(0, 160);
        throw new Error(`${method} ${path} -> HTTP ${res.status}${detail ? " - " + detail : ""}`);
      }
      return data?.result ?? data;
    }
    /** Raw call for diagnostics: never throws, returns status and the start of the body. */
    async call(method, path, body) {
      try {
        const headers = { "X-Connection-Key": this.key, Accept: "application/json" };
        if (this.appId) headers.Authorization = `Bearer ${this.appId}`;
        if (body !== void 0) headers["Content-Type"] = "application/json";
        const res = await fetch(this.base + path, {
          method,
          headers,
          body: body === void 0 ? void 0 : JSON.stringify(body)
        });
        return { status: res.status, text: (await res.text()).replace(/\s+/g, " ") };
      } catch (e) {
        return { status: 0, text: "network error: " + String(e?.message ?? e) };
      }
    }
    async connected() {
      const r = await this.req("/connected");
      return !!r?.connected;
    }
    /** Estimates the offset between this computer's clock and Handy's server clock. */
    async syncClock(samples = 6) {
      const found = [];
      for (let i = 0; i < samples; i++) {
        const t0 = Date.now();
        const res = await fetch(this.base + "/servertime");
        const data = await res.json();
        const t1 = Date.now();
        if (typeof data?.server_time !== "number") continue;
        found.push({ rtd: t1 - t0, offset: data.server_time + (t1 - t0) / 2 - t1 });
      }
      if (!found.length) throw new Error("Could not read the Handy server time");
      found.sort((a, b) => a.rtd - b.rtd);
      const best = found.slice(0, Math.max(1, Math.ceil(found.length * 0.6)));
      this.offset = best.reduce((s, f) => s + f.offset, 0) / best.length;
    }
    serverNow() {
      return Math.round(Date.now() + this.offset);
    }
    clockSync() {
      return this.req("/hstp/clocksync?s=true");
    }
    hspSetup() {
      return this.req("/hsp/setup", "PUT", {});
    }
    hspAdd(points, tailIndex, flush) {
      return this.req("/hsp/add", "PUT", { points, tail_point_stream_index: tailIndex, flush });
    }
    hspPlay(startTime, serverTime) {
      return this.req("/hsp/play", "PUT", {
        start_time: startTime,
        server_time: serverTime,
        pause_on_starving: false,
        loop: false
      });
    }
    /** Stops the stroke. Falls back to pause if this API version has no /hsp/stop. */
    async hspStop(keepalive = false) {
      try {
        return await this.req("/hsp/stop", "PUT", void 0, keepalive);
      } catch (e) {
        if (String(e?.message).includes("HTTP 404")) return this.req("/hsp/pause", "PUT", void 0, keepalive);
        throw e;
      }
    }
  }

  class HandyController {
    constructor() {
      this.status = "off";
      this.message = "";
      this.pattern = "";
      this.api = null;
      this.sig = "";
      this.t0 = 0;
      this.session = false;
      this.tail = 0;
      this.counter = 0;
      this.lastSerial = -1;
      this.failures = 0;
      this.pickIdx = -1;
      this.chain = Promise.resolve();
      this.listeners = /* @__PURE__ */ new Set();
    }
    subscribe(fn) {
      this.listeners.add(fn);
      return () => {
        this.listeners.delete(fn);
      };
    }
    set(status, message = "") {
      this.status = status;
      this.message = message;
      this.listeners.forEach((l) => l());
    }
    enqueue(fn) {
      this.chain = this.chain.then(fn).catch((e) => this.fail(e));
      return this.chain;
    }
    fail(e) {
      this.session = false;
      this.api?.hspStop().catch(() => {
      });
      this.set("error", String(e?.message ?? e));
    }
    getApi(s) {
      const sig = [s.apiBase, s.appId, s.connectionKey].join("|");
      if (!this.api || sig !== this.sig) {
        this.api = new HandyApi(s.apiBase, s.appId, s.connectionKey);
        this.sig = sig;
        this.session = false;
        if (this.status !== "error") this.set("off");
      }
      return this.api;
    }
    /** Call when a slideshow starts. */
    begin() {
      this.failures = 0;
      this.counter = 0;
      this.lastSerial = -1;
      this.pickIdx = -1;
    }
    async connectInner() {
      const s = handySettings.get();
      if (!s.appId || !s.connectionKey) throw new Error("Enter the Application ID and Connection key first.");
      const api = this.getApi(s);
      this.set("connecting");
      if (!await api.connected()) throw new Error("The Handy is not connected - check the connection key and that it is online.");
      await api.syncClock();
      try {
        await api.clockSync();
      } catch {
      }
      this.set("ready");
    }
    /** Checks the key and the device (used by the "Connect" button). */
    connect() {
      this.failures = 0;
      return this.enqueue(() => this.connectInner());
    }
    choosePattern(s) {
      const list = s.patterns.length ? s.patterns : [makePattern()];
      const every = Math.max(1, s.every);
      if (s.mode === "sequence") {
        this.pickIdx = Math.floor(this.counter / every) % list.length;
      } else if (s.mode === "random") {
        if (this.pickIdx < 0 || this.counter % every === 0) {
          let n = Math.floor(Math.random() * list.length);
          if (list.length > 1 && n === this.pickIdx) n = (n + 1) % list.length;
          this.pickIdx = n;
        }
      } else {
        return list.find((p) => p.id === s.activeId) ?? list[0];
      }
      return list[this.pickIdx % list.length];
    }
    /**
     * Every slide starts a fresh HSP session: setup -> add points -> play. Stream
     * time 0 is scheduled `lead` ms from now, so beat 1 of the curve lands just
     * after the picture changes no matter how long the requests take (as long as
     * they finish within `lead`).
     */
    async plan(durationMs, pattern, cycles) {
      const s = handySettings.get();
      const api = this.getApi(s);
      await api.hspSetup();
      const lead = Math.max(s.latencyMs, 700);
      this.t0 = api.serverNow() + lead;
      this.tail = 0;
      this.session = true;
      const range = Math.max(1, s.rangeMax - s.rangeMin);
      const requested = durationMs / Math.max(1, cycles);
      const cycleMs = Math.max(requested, minCycleMs(pattern, range, s.maxSpeed), 250);
      const pts = buildPoints(pattern, {
        startMs: 50,
        windowMs: durationMs + FADE_MS + 1e3,
        cycleMs,
        minPct: s.rangeMin,
        maxPct: s.rangeMax
      });
      for (let i = 0; i < pts.length; i += 100) {
        const chunk = pts.slice(i, i + 100);
        this.tail += chunk.length;
        await api.hspAdd(chunk, this.tail - 1, i === 0);
      }
      await api.hspPlay(0, this.t0);
      this.pattern = pattern.name;
      this.set("playing");
    }
    /** Call once per shown slide (and again if its duration changes). */
    playSlide(durationMs, serial, finishing = false) {
      return this.enqueue(async () => {
        const s = handySettings.get();
        if (!s.enabled) return;
        if (this.status === "error" && this.failures >= 3) return;
        try {
          if (this.status === "off" || this.status === "connecting" || this.status === "error") {
            await this.connectInner();
          }
          if (serial !== this.lastSerial) {
            this.lastSerial = serial;
            this.counter++;
          }
          const finish = finishing ? s.patterns.find((p) => p.id === s.finishPatternId) : void 0;
          if (finish) {
            await this.plan(durationMs, finish, s.finishCycles > 0 ? s.finishCycles : s.cyclesPerSlide);
          } else {
            await this.plan(durationMs, this.choosePattern(s), s.cyclesPerSlide);
          }
          this.failures = 0;
        } catch (e) {
          this.failures++;
          throw e;
        }
      });
    }
    /** Plays one pattern for a few seconds (the "Test" button). */
    test(pattern, ms = 8e3) {
      window.clearTimeout(this.testTimer);
      return this.enqueue(async () => {
        if (this.status === "off" || this.status === "connecting" || this.status === "error") {
          this.set("off");
          await this.connectInner();
        }
        await this.plan(ms, pattern, handySettings.get().cyclesPerSlide);
        this.testTimer = window.setTimeout(() => this.pause(), ms + 500);
      });
    }
    /** Stops the stroke (but keeps the connection). */
    pause() {
      window.clearTimeout(this.testTimer);
      if (!this.session) return Promise.resolve();
      return this.enqueue(async () => {
        this.session = false;
        try {
          await this.api?.hspStop();
        } catch {
        }
        if (this.status === "playing") this.set("ready");
      });
    }
    /** Panic: stops right now (not queued behind other requests) and switches the Handy off. */
    panic() {
      window.clearTimeout(this.testTimer);
      this.session = false;
      handySettings.patch({ enabled: false });
      this.api?.hspStop().catch(() => {
      });
      if (this.status !== "error") this.set("ready");
    }
    /** Walks through the API calls one by one and reports what each answered. */
    async diagnose() {
      const s = handySettings.get();
      if (!s.connectionKey) return ["No connection key entered."];
      const out = [
        `API address: ${s.apiBase}`,
        `Application ID: ${s.appId ? `entered (${s.appId.length} characters)` : "MISSING"}`
      ];
      const api = this.getApi(s);
      const steps = [
        ["GET", "/connected"],
        ["GET", "/info"],
        ["GET", "/mode"],
        ["PUT", "/hsp/setup", {}],
        ["GET", "/hsp/state"],
        ["PUT", "/hsp/stop"]
      ];
      for (const [method, path, body] of steps) {
        const r = await api.call(method, path, body);
        out.push(`${method} ${path} -> ${r.status}${r.text ? "  " + r.text.slice(0, 240) : ""}`);
      }
      this.session = false;
      return out;
    }
    /** Best-effort stop when the tab is closed. */
    stopOnUnload() {
      if (this.session) this.api?.hspStop(true).catch(() => {
      });
    }
  }
  const handy = new HandyController();
  window.addEventListener("pagehide", () => handy.stopOnUnload());
  function useHandyStatus() {
    const [, force] = useState(0);
    useEffect(() => handy.subscribe(() => force((n) => n + 1)), []);
    return { status: handy.status, message: handy.message, pattern: handy.pattern };
  }

  function OrientBlock({ title, o, onChange }) {
    return /* @__PURE__ */ h("div", { className: "kbg-set-block" }, /* @__PURE__ */ h("h4", null, title), /* @__PURE__ */ h(Range, { label: "Zoom from", value: o.zoomMin, min: 1, max: 1.6, step: 0.01, unit: "\xD7", onChange: (v) => onChange({ zoomMin: v }) }), /* @__PURE__ */ h(Range, { label: "Zoom to", value: o.zoomMax, min: 1, max: 2, step: 0.01, unit: "\xD7", onChange: (v) => onChange({ zoomMax: v }) }), /* @__PURE__ */ h(Range, { label: "Pan", value: o.pan, min: 0, max: 150, unit: "%", onChange: (v) => onChange({ pan: v }) }), /* @__PURE__ */ h(Range, { label: "Tilt", value: o.tilt, min: 0, max: 8, step: 0.5, unit: "\xB0", onChange: (v) => onChange({ tilt: v }) }), /* @__PURE__ */ h(
      Select,
      {
        label: "Fit",
        value: o.fit,
        onChange: (v) => onChange({ fit: v }),
        options: [{ value: "auto", label: "Auto" }, { value: "cover", label: "Fill screen" }, { value: "contain", label: "Whole image" }]
      }
    ));
  }
  function LookTab() {
    const s = settingsStore.use();
    const set = (p) => settingsStore.patch(p);
    const setOrient = (k, p) => settingsStore.update((st) => ({ ...st, [k]: { ...st[k], ...p } }));
    const setFinishing = (p) => settingsStore.update((st) => ({ ...st, finishing: { ...st.finishing, ...p } }));
    const faces = faceDetectionAvailable();
    return /* @__PURE__ */ h("div", null, /* @__PURE__ */ h("div", { className: "kbg-set-block" }, /* @__PURE__ */ h("h4", null, "Playback"), /* @__PURE__ */ h(Range, { label: "Seconds per image", value: s.duration, min: 3, max: 30, unit: "s", onChange: (v) => set({ duration: v }) }), /* @__PURE__ */ h(
      Select,
      {
        label: "Effect",
        value: s.effect,
        onChange: (v) => set({ effect: v }),
        options: [{ value: "kenburns", label: "Ken Burns" }, { value: "fade", label: "Fade only" }]
      }
    ), /* @__PURE__ */ h(Range, { label: "Zoom-out chance", value: s.zoomOutChance, min: 0, max: 100, unit: "%", onChange: (v) => set({ zoomOutChance: v }) }), /* @__PURE__ */ h(Check, { label: "Shuffle", checked: s.shuffle, onChange: (v) => set({ shuffle: v }) })), /* @__PURE__ */ h("div", { className: "kbg-set-cols" }, /* @__PURE__ */ h(OrientBlock, { title: "Landscape images", o: s.landscape, onChange: (p) => setOrient("landscape", p) }), /* @__PURE__ */ h(OrientBlock, { title: "Portrait images", o: s.portrait, onChange: (p) => setOrient("portrait", p) })), /* @__PURE__ */ h("div", { className: "kbg-set-block" }, /* @__PURE__ */ h("h4", null, "Background behind the image"), /* @__PURE__ */ h(
      Select,
      {
        label: "Fill with",
        value: s.background,
        onChange: (v) => set({ background: v }),
        options: [
          { value: "black", label: "Black" },
          { value: "color", label: "Colours from the image" },
          { value: "blur", label: "Blurred copy of the image" }
        ]
      }
    ), s.background === "color" && /* @__PURE__ */ h(Range, { label: "Brightness", value: s.bgBrightness, min: 20, max: 100, unit: "%", onChange: (v) => set({ bgBrightness: v }) })), /* @__PURE__ */ h("div", { className: "kbg-set-block" }, /* @__PURE__ */ h("h4", null, "Finishing mode"), /* @__PURE__ */ h(
      Check,
      {
        label: "Speed up (or slow down) at the end of the gallery",
        checked: s.finishing.enabled,
        onChange: (v) => setFinishing({ enabled: v })
      }
    ), /* @__PURE__ */ h(Range, { label: "Last part", value: s.finishing.percent, min: 10, max: 25, unit: "%", onChange: (v) => setFinishing({ percent: v }) }), /* @__PURE__ */ h(Range, { label: "Seconds per image", value: s.finishing.duration, min: 1, max: 30, unit: "s", onChange: (v) => setFinishing({ duration: v }) }), /* @__PURE__ */ h("p", { className: "kbg-note" }, "The finishing curve and its strokes per image are chosen in the Handy tab.")), /* @__PURE__ */ h("div", { className: "kbg-set-block" }, /* @__PURE__ */ h("h4", null, "Faces"), /* @__PURE__ */ h(Check, { label: "Zoom in on faces (experimental)", checked: s.faceZoom, onChange: (v) => set({ faceZoom: v }) }), !faces && s.faceZoom && /* @__PURE__ */ h("p", { className: "kbg-note" }, "This browser has no face detection (Chrome/Edge only, behind the flag chrome://flags/#enable-experimental-web-platform-features). Images are zoomed as usual.")), /* @__PURE__ */ h("button", { className: "kbg-link", onClick: () => settingsStore.update(() => ({ ...DEFAULT_SETTINGS })) }, "Reset look to defaults"));
  }
  function HandyTab({ goPatterns }) {
    const s = handySettings.use();
    const st = useHandyStatus();
    const [keyMsg, setKeyMsg] = useState("");
    const [diag, setDiag] = useState("");
    const set = (p) => handySettings.patch(p);
    const active = s.patterns.find((p) => p.id === s.activeId) ?? s.patterns[0];
    const useStashKey = async () => {
      try {
        const k = await fetchStashHandyKey();
        if (k) {
          set({ connectionKey: k });
          setKeyMsg("Key copied from Stash.");
        } else setKeyMsg("Stash has no Handy key saved.");
      } catch (e) {
        setKeyMsg(String(e?.message ?? e));
      }
    };
    const dot = { off: "grey", connecting: "orange", ready: "green", playing: "green", error: "red" };
    return /* @__PURE__ */ h("div", null, /* @__PURE__ */ h("p", { className: "kbg-note" }, "Controls a Handy 2 through Handy's cloud (API v3). The slide change is beat 1 of the curve, which then repeats. Start with a small range and a low max speed."), /* @__PURE__ */ h("div", { className: "kbg-set-block" }, /* @__PURE__ */ h("h4", null, "Connection"), /* @__PURE__ */ h(TextField, { label: "Application ID", value: s.appId, onChange: (v) => set({ appId: v.trim() }), placeholder: "from your Handy account (API key)" }), /* @__PURE__ */ h(TextField, { label: "Connection key", type: "password", value: s.connectionKey, onChange: (v) => set({ connectionKey: v.trim() }) }), /* @__PURE__ */ h("div", { className: "kbg-set-row kbg-set-actions" }, /* @__PURE__ */ h("button", { className: "btn btn-secondary btn-sm", onClick: useStashKey }, "Use the key from Stash"), /* @__PURE__ */ h("button", { className: "btn btn-secondary btn-sm", onClick: () => handy.connect() }, "Connect / test"), /* @__PURE__ */ h("button", { className: "btn btn-secondary btn-sm", onClick: async () => {
      setDiag("Running\u2026");
      setDiag((await handy.diagnose()).join("\n"));
    } }, "Diagnose"), /* @__PURE__ */ h("span", { className: "kbg-dot kbg-dot-" + dot[st.status] }), /* @__PURE__ */ h("span", { className: "kbg-status" }, st.status, st.message ? ` - ${st.message}` : "")), keyMsg && /* @__PURE__ */ h("p", { className: "kbg-note" }, keyMsg), diag && /* @__PURE__ */ h("pre", { className: "kbg-diag" }, diag), /* @__PURE__ */ h(TextField, { label: "API address", value: s.apiBase, onChange: (v) => set({ apiBase: v.trim() }) })), /* @__PURE__ */ h("div", { className: "kbg-set-block" }, /* @__PURE__ */ h("h4", null, "Motion"), /* @__PURE__ */ h(Check, { label: "Handy on during slideshows", checked: s.enabled, onChange: (v) => set({ enabled: v }) }), /* @__PURE__ */ h(Range, { label: "Lowest point", value: s.rangeMin, min: 0, max: 95, unit: "%", onChange: (v) => set({ rangeMin: Math.min(v, s.rangeMax - 5) }) }), /* @__PURE__ */ h(Range, { label: "Highest point", value: s.rangeMax, min: 5, max: 100, unit: "%", onChange: (v) => set({ rangeMax: Math.max(v, s.rangeMin + 5) }) }), /* @__PURE__ */ h(Range, { label: "Max speed", value: s.maxSpeed, min: 50, max: 400, step: 10, unit: "%/s", onChange: (v) => set({ maxSpeed: v }) }), /* @__PURE__ */ h(Range, { label: "Strokes per image", value: s.cyclesPerSlide, min: 1, max: 12, onChange: (v) => set({ cyclesPerSlide: v }) }), /* @__PURE__ */ h(Range, { label: "Sync delay", value: Math.max(700, s.latencyMs), min: 700, max: 2e3, step: 50, unit: " ms", onChange: (v) => set({ latencyMs: v }) })), /* @__PURE__ */ h("div", { className: "kbg-set-block" }, /* @__PURE__ */ h("h4", null, "Curves"), /* @__PURE__ */ h(
      Select,
      {
        label: "Use",
        value: s.mode,
        onChange: (v) => set({ mode: v }),
        options: [
          { value: "fixed", label: "One curve" },
          { value: "random", label: "Random curve" },
          { value: "sequence", label: "Curves in order" }
        ]
      }
    ), s.mode === "fixed" ? /* @__PURE__ */ h(
      Select,
      {
        label: "Curve",
        value: active?.id ?? "",
        onChange: (v) => set({ activeId: v }),
        options: s.patterns.map((p) => ({ value: p.id, label: p.name }))
      }
    ) : /* @__PURE__ */ h(Range, { label: "Change every", value: s.every, min: 1, max: 50, unit: " images", onChange: (v) => set({ every: v }) }), /* @__PURE__ */ h(
      Select,
      {
        label: "Finishing curve",
        value: s.finishPatternId,
        onChange: (v) => set({ finishPatternId: v }),
        options: [{ value: "", label: "Same as above" }, ...s.patterns.map((p) => ({ value: p.id, label: p.name }))]
      }
    ), s.finishPatternId !== "" && /* @__PURE__ */ h(Range, { label: "Finishing strokes/image", value: s.finishCycles, min: 0, max: 24, onChange: (v) => set({ finishCycles: v }) }), s.finishPatternId !== "" && s.finishCycles === 0 && /* @__PURE__ */ h("p", { className: "kbg-note" }, "0 = same number of strokes per image as normal."), /* @__PURE__ */ h("div", { className: "kbg-set-row kbg-set-actions" }, /* @__PURE__ */ h("button", { className: "btn btn-secondary btn-sm", onClick: goPatterns }, "Edit curves\u2026"), /* @__PURE__ */ h("button", { className: "btn btn-secondary btn-sm", disabled: !active, onClick: () => active && handy.test(active) }, "Test 8 s"), /* @__PURE__ */ h("button", { className: "btn btn-danger btn-sm", onClick: () => handy.panic() }, "STOP"), st.pattern && st.status === "playing" && /* @__PURE__ */ h("span", { className: "kbg-status" }, "playing: ", st.pattern))));
  }
  function PatternsTab() {
    const s = handySettings.use();
    const look = settingsStore.use();
    const [sel, setSel] = useState(s.activeId);
    const pattern = s.patterns.find((p) => p.id === sel) ?? s.patterns[0];
    const setPatterns = (patterns, extra = {}) => handySettings.patch({ patterns, ...extra });
    const replace = (p) => setPatterns(s.patterns.map((q) => q.id === p.id ? p : q));
    const add = (base) => {
      const np = base ? { ...makePattern(), name: base.name + " copy", smooth: base.smooth, points: base.points.map((q) => ({ ...q })) } : makePattern();
      setPatterns([...s.patterns, np]);
      setSel(np.id);
    };
    const remove = () => {
      if (s.patterns.length < 2 || !pattern) return;
      const rest = s.patterns.filter((p) => p.id !== pattern.id);
      setPatterns(rest, s.activeId === pattern.id ? { activeId: rest[0].id } : {});
      setSel(rest[0].id);
    };
    if (!pattern) return null;
    const previewMs = Math.max(600, look.duration * 1e3 / Math.max(1, s.cyclesPerSlide));
    return /* @__PURE__ */ h("div", null, /* @__PURE__ */ h("div", { className: "kbg-set-row kbg-set-actions" }, /* @__PURE__ */ h("select", { value: pattern.id, onChange: (e) => setSel(e.target.value) }, s.patterns.map((p) => /* @__PURE__ */ h("option", { key: p.id, value: p.id }, p.name))), /* @__PURE__ */ h("button", { className: "btn btn-secondary btn-sm", onClick: () => add() }, "New"), /* @__PURE__ */ h("button", { className: "btn btn-secondary btn-sm", onClick: () => add(pattern) }, "Duplicate"), /* @__PURE__ */ h("button", { className: "btn btn-secondary btn-sm", disabled: s.patterns.length < 2, onClick: remove }, "Delete")), /* @__PURE__ */ h(TextField, { label: "Name", value: pattern.name, onChange: (v) => replace({ ...pattern, name: v }) }), /* @__PURE__ */ h(CurveEditor, { pattern, cycleMs: previewMs, onChange: replace }), /* @__PURE__ */ h("p", { className: "kbg-note" }, "Drag the points. Double-click empty space to add one, double-click a point (or Alt+click) to remove it. Left edge = start of a stroke (the slide change). Up = top of the stroke range."), /* @__PURE__ */ h("div", { className: "kbg-set-row kbg-set-actions" }, /* @__PURE__ */ h(Check, { label: "Smooth", checked: pattern.smooth, onChange: (v) => replace({ ...pattern, smooth: v }) }), /* @__PURE__ */ h("select", { value: "", onChange: (e) => {
      const pr = PRESETS.find((x) => x.name === e.target.value);
      if (pr) replace({ ...pattern, smooth: pr.smooth, points: pr.points.map((q) => ({ ...q })) });
    } }, /* @__PURE__ */ h("option", { value: "" }, "Replace with preset\u2026"), PRESETS.map((x) => /* @__PURE__ */ h("option", { key: x.name, value: x.name }, x.name))), /* @__PURE__ */ h("button", { className: "btn btn-secondary btn-sm", onClick: () => handy.test(pattern) }, "Test 8 s"), /* @__PURE__ */ h("button", { className: "btn btn-danger btn-sm", onClick: () => handy.panic() }, "STOP")));
  }
  function SettingsDialog({ onClose, initialTab = "look" }) {
    const [tab, setTab] = useState(initialTab);
    const tabs = [["look", "Look"], ["handy", "Handy"], ["patterns", "Curves"]];
    return /* @__PURE__ */ h("div", { className: "kbg-dialog-back", onMouseDown: onClose }, /* @__PURE__ */ h("div", { className: "kbg-dialog", onMouseDown: (e) => e.stopPropagation() }, /* @__PURE__ */ h("div", { className: "kbg-dialog-head" }, /* @__PURE__ */ h("div", { className: "kbg-tabs" }, tabs.map(([id, label]) => /* @__PURE__ */ h("button", { key: id, className: "kbg-tab" + (tab === id ? " kbg-tab-on" : ""), onClick: () => setTab(id) }, label))), /* @__PURE__ */ h("button", { className: "kbg-btn", title: "Close", onClick: onClose }, "\u2715")), /* @__PURE__ */ h("div", { className: "kbg-dialog-body" }, tab === "look" && /* @__PURE__ */ h(LookTab, null), tab === "handy" && /* @__PURE__ */ h(HandyTab, { goPatterns: () => setTab("patterns") }), tab === "patterns" && /* @__PURE__ */ h(PatternsTab, null))));
  }

  const DURATIONS = [3, 5, 8, 12, 20, 30];
  function makeOrder(n, shuffle) {
    const order = Array.from({ length: n }, (_, i) => i);
    if (shuffle) {
      for (let i = n - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }
    }
    return order;
  }
  function SlideView({ slide, leaving, settings, paused }) {
    const kenburns = settings.effect === "kenburns";
    const { kb } = slide;
    const style = { objectFit: slide.fit };
    if (kenburns) {
      style["--x0"] = `${kb.x0}%`;
      style["--y0"] = `${kb.y0}%`;
      style["--x1"] = `${kb.x1}%`;
      style["--y1"] = `${kb.y1}%`;
      style["--s0"] = kb.s0;
      style["--s1"] = kb.s1;
      style["--r0"] = `${kb.r0}deg`;
      style["--r1"] = `${kb.r1}deg`;
      style.animationDuration = `${slide.seconds * 1e3 + FADE_MS + 300}ms`;
      style.animationPlayState = paused ? "paused" : "running";
    }
    return /* @__PURE__ */ h("div", { className: "kbg-slide " + (leaving ? "kbg-leave" : "kbg-enter"), style: { background: slide.bg } }, slide.blur && /* @__PURE__ */ h("img", { className: "kbg-bgblur", src: slide.url, draggable: false }), /* @__PURE__ */ h("img", { className: "kbg-img" + (kenburns ? " kbg-kb" : ""), src: slide.url, style, draggable: false }));
  }
  function Slideshow({ gallery, onClose }) {
    const rootRef = useRef(null);
    const [images, setImages] = useState(null);
    const [error, setError] = useState(null);
    const settings = settingsStore.use();
    const handyCfg = handySettings.use();
    const handyState = useHandyStatus();
    const [cur, setCur] = useState(null);
    const [prev, setPrev] = useState(null);
    const [paused, setPaused] = useState(false);
    const [uiVisible, setUiVisible] = useState(true);
    const [dialog, setDialog] = useState(null);
    const curRef = useRef(null);
    curRef.current = cur;
    const busy = useRef(false);
    const serial = useRef(0);
    const hideTimer = useRef(void 0);
    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;
    const touchX = useRef(null);
    const halted = paused || dialog !== null;
    useEffect(() => {
      let cancelled = false;
      fetchGalleryImages(gallery.id).then((imgs) => {
        if (cancelled) return;
        if (!imgs.length) setError("This gallery has no images.");
        setImages(imgs);
      }).catch((e) => !cancelled && setError(String(e?.message ?? e)));
      return () => {
        cancelled = true;
      };
    }, [gallery.id]);
    const order = useMemo(
      () => images ? makeOrder(images.length, settings.shuffle) : [],
      [images, settings.shuffle]
    );
    const show = useCallback(
      async (pos) => {
        if (busy.current || !images || !order.length) return;
        busy.current = true;
        try {
          const url = images[order[pos]].url;
          const faces = settingsStore.get().faceZoom;
          const info = await loadInfo(url, faces);
          setPrev(curRef.current);
          setCur(buildSlide(++serial.current, pos, order.length, url, info, settingsStore.get()));
          loadInfo(images[order[(pos + 1) % order.length]].url, faces);
        } finally {
          busy.current = false;
        }
      },
      [images, order]
    );
    const step = useCallback(
      (delta) => {
        const n = order.length;
        if (!n) return;
        const base = curRef.current ? curRef.current.pos : 0;
        show((base + delta + n) % n);
      },
      [order, show]
    );
    useEffect(() => {
      if (images && order.length && !curRef.current) show(0);
    }, [images, order, show]);
    useEffect(() => {
      if (!cur || halted || order.length < 2) return;
      const t = window.setTimeout(() => step(1), cur.seconds * 1e3);
      return () => clearTimeout(t);
    }, [cur, halted, order, step]);
    useEffect(() => {
      if (!prev) return;
      const t = window.setTimeout(() => setPrev(null), FADE_MS + 150);
      return () => clearTimeout(t);
    }, [prev]);
    useEffect(() => {
      handy.begin();
      return () => {
        handy.pause();
      };
    }, []);
    useEffect(() => {
      if (!cur) return;
      if (halted || !handyCfg.enabled) {
        handy.pause();
        return;
      }
      handy.playSlide(cur.seconds * 1e3, cur.serial, cur.finishing);
    }, [cur?.serial, halted, handyCfg.enabled]);
    useEffect(() => {
      rootRef.current?.requestFullscreen?.().catch(() => {
      });
      const onFs = () => {
        if (!document.fullscreenElement) onCloseRef.current();
      };
      document.addEventListener("fullscreenchange", onFs);
      let lock;
      navigator.wakeLock?.request("screen").then((l) => lock = l).catch(() => {
      });
      return () => {
        document.removeEventListener("fullscreenchange", onFs);
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {
        });
        lock?.release?.();
      };
    }, []);
    const poke = useCallback(() => {
      setUiVisible(true);
      clearTimeout(hideTimer.current);
      hideTimer.current = window.setTimeout(() => setUiVisible(false), 2500);
    }, []);
    useEffect(() => {
      poke();
      return () => clearTimeout(hideTimer.current);
    }, [poke]);
    useEffect(() => {
      const onKey = (e) => {
        if (e.key === "Escape") {
          if (dialog !== null) setDialog(null);
          else onCloseRef.current();
          return;
        }
        const el = e.target;
        if (dialog !== null || ["INPUT", "SELECT", "TEXTAREA", "CANVAS"].includes(el?.tagName)) return;
        switch (e.key) {
          case "ArrowRight":
            step(1);
            break;
          case "ArrowLeft":
            step(-1);
            break;
          case " ":
            setPaused((p) => !p);
            e.preventDefault();
            break;
          default:
            return;
        }
        poke();
      };
      window.addEventListener("keydown", onKey);
      return () => window.removeEventListener("keydown", onKey);
    }, [step, poke, dialog]);
    const toggleHandy = () => {
      if (!handyCfg.appId || !handyCfg.connectionKey) setDialog("handy");
      else handySettings.patch({ enabled: !handyCfg.enabled });
    };
    const slides = [prev, cur].filter(Boolean);
    const total = images?.length ?? 0;
    const position = cur && order.length ? order[cur.pos] + 1 : 0;
    const handyDot = !handyCfg.enabled ? "off" : handyState.status;
    const node = /* @__PURE__ */ h(
      "div",
      {
        ref: rootRef,
        className: "kbg-overlay" + (uiVisible || halted ? " kbg-ui" : ""),
        onMouseMove: poke,
        onTouchStart: (e) => {
          touchX.current = e.touches[0].clientX;
        },
        onTouchEnd: (e) => {
          const start = touchX.current;
          touchX.current = null;
          if (start == null || dialog !== null) return;
          const dx = e.changedTouches[0].clientX - start;
          if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1);
          else poke();
        }
      },
      slides.map((s) => /* @__PURE__ */ h(SlideView, { key: s.serial, slide: s, leaving: !cur || s.serial !== cur.serial, settings, paused: halted })),
      !cur && !error && /* @__PURE__ */ h("div", { className: "kbg-msg" }, "Loading\u2026"),
      error && /* @__PURE__ */ h("div", { className: "kbg-msg" }, error),
      /* @__PURE__ */ h("div", { className: "kbg-bar kbg-top" }, /* @__PURE__ */ h("div", { className: "kbg-title" }, galleryTitle(gallery)), cur?.finishing && /* @__PURE__ */ h("div", { className: "kbg-finish" }, "Finishing"), /* @__PURE__ */ h("div", { className: "kbg-counter" }, position, " / ", total), /* @__PURE__ */ h("button", { className: "kbg-btn", title: "Close (Esc)", onClick: () => onClose() }, "\u2715")),
      /* @__PURE__ */ h("div", { className: "kbg-bar kbg-bottom" }, /* @__PURE__ */ h("button", { className: "kbg-btn", title: "Previous (\u2190)", onClick: () => step(-1) }, "\u2039"), /* @__PURE__ */ h("button", { className: "kbg-btn", title: "Play/Pause (Space)", onClick: () => setPaused((p) => !p) }, paused ? "\u25B6" : "\u275A\u275A"), /* @__PURE__ */ h("button", { className: "kbg-btn", title: "Next (\u2192)", onClick: () => step(1) }, "\u203A"), /* @__PURE__ */ h("span", { className: "kbg-spacer" }), /* @__PURE__ */ h("label", { className: "kbg-field" }, "Delay", /* @__PURE__ */ h("select", { value: settings.duration, onChange: (e) => settingsStore.patch({ duration: Number(e.target.value) }) }, DURATIONS.map((d) => /* @__PURE__ */ h("option", { key: d, value: d }, d, "s")))), /* @__PURE__ */ h("label", { className: "kbg-field" }, /* @__PURE__ */ h("input", { type: "checkbox", checked: settings.shuffle, onChange: (e) => settingsStore.patch({ shuffle: e.target.checked }) }), "Shuffle"), /* @__PURE__ */ h(
        "button",
        {
          className: "kbg-btn kbg-btn-wide",
          title: handyState.message || `Handy: ${handyDot}` + (handyState.pattern && handyDot === "playing" ? ` (${handyState.pattern})` : ""),
          onClick: toggleHandy
        },
        /* @__PURE__ */ h("span", { className: "kbg-dot kbg-dot-" + { off: "grey", connecting: "orange", ready: "green", playing: "green", error: "red" }[handyDot] }),
        "Handy"
      ), /* @__PURE__ */ h("button", { className: "kbg-btn", title: "Settings", onClick: () => setDialog("look") }, "\u2699")),
      handyCfg.enabled && handyState.status === "error" && /* @__PURE__ */ h("div", { className: "kbg-handy-err", onClick: () => setDialog("handy") }, "Handy: ", handyState.message, " (click for settings)"),
      dialog !== null && /* @__PURE__ */ h(SettingsDialog, { initialTab: dialog, onClose: () => setDialog(null) })
    );
    const portal = window.PluginApi?.ReactDOM?.createPortal;
    return portal ? portal(node, document.body) : node;
  }

  const errMsg = (e) => String(e?.message ?? e);
  const performerUrl = (id) => `${ROUTE}?performer=${id}`;
  function HomeView({ onOpen }) {
    const [rows, setRows] = useState([]);
    const [topRated, setTopRated] = useState([]);
    const [recent, setRecent] = useState(null);
    const [error, setError] = useState(null);
    useEffect(() => {
      fetchRecentGalleries(60).then((p) => setRecent(p.galleries)).catch((e) => setError(errMsg(e)));
      fetchTopRatedGalleries(20).then(setTopRated).catch((e) => console.warn("[KBG] top rated:", e));
      fetchRecentlyPlayedPerformers(5).then(
        (performers) => Promise.all(
          performers.map(async (performer) => ({
            performer,
            galleries: (await fetchGalleries({ perPage: 12, performerId: performer.id })).galleries
          }))
        )
      ).then((r) => setRows(r.filter((x) => x.galleries.length))).catch((e) => console.warn("[KBG] performers:", e));
    }, []);
    return /* @__PURE__ */ h("div", null, /* @__PURE__ */ h(Section, { title: "Performers" }, /* @__PURE__ */ h(PerformerPicker, null)), rows.map(({ performer, galleries }) => /* @__PURE__ */ h(
      Section,
      {
        key: performer.id,
        title: performer.name,
        avatar: performer.image_path,
        viewAllTo: performerUrl(performer.id)
      },
      /* @__PURE__ */ h("div", { className: "kbg-row" }, galleries.map((g) => /* @__PURE__ */ h(GalleryCard, { key: g.id, gallery: g, onOpen })))
    )), topRated.length > 0 && /* @__PURE__ */ h(Section, { title: "Highest rated galleries" }, /* @__PURE__ */ h("div", { className: "kbg-row" }, topRated.map((g) => /* @__PURE__ */ h(GalleryCard, { key: g.id, gallery: g, onOpen })))), /* @__PURE__ */ h(Section, { title: "Recently added galleries" }, error && /* @__PURE__ */ h("p", { className: "kbg-error" }, error), !recent && !error && /* @__PURE__ */ h("p", null, "Loading\u2026"), recent && !recent.length && /* @__PURE__ */ h("p", null, "No galleries found."), /* @__PURE__ */ h("div", { className: "kbg-grid" }, recent?.map((g) => /* @__PURE__ */ h(GalleryCard, { key: g.id, gallery: g, onOpen })))));
  }
  const PER_PAGE = 48;
  function PerformerView({ id, onOpen }) {
    const [performer, setPerformer] = useState(null);
    const [galleries, setGalleries] = useState([]);
    const [count, setCount] = useState(0);
    const [page, setPage] = useState(1);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    useEffect(() => {
      setGalleries([]);
      setCount(0);
      setPage(1);
      setError(null);
      fetchPerformer(id).then(setPerformer).catch((e) => setError(errMsg(e)));
    }, [id]);
    useEffect(() => {
      let cancelled = false;
      setLoading(true);
      fetchGalleries({ perPage: PER_PAGE, page, performerId: id }).then((r) => {
        if (cancelled) return;
        setCount(r.count);
        setGalleries((prev) => page === 1 ? r.galleries : [...prev, ...r.galleries]);
      }).catch((e) => !cancelled && setError(errMsg(e))).finally(() => !cancelled && setLoading(false));
      return () => {
        cancelled = true;
      };
    }, [id, page]);
    return /* @__PURE__ */ h("div", null, /* @__PURE__ */ h(AppLink, { to: ROUTE, className: "kbg-back" }, "\u2190 All galleries"), /* @__PURE__ */ h(Section, { title: performer ? `${performer.name} (${count})` : "Loading\u2026", avatar: performer?.image_path }, error && /* @__PURE__ */ h("p", { className: "kbg-error" }, error), /* @__PURE__ */ h("div", { className: "kbg-grid" }, galleries.map((g) => /* @__PURE__ */ h(GalleryCard, { key: g.id, gallery: g, onOpen }))), loading && /* @__PURE__ */ h("p", null, "Loading\u2026"), !loading && galleries.length < count && /* @__PURE__ */ h("button", { className: "btn btn-secondary kbg-more", onClick: () => setPage((p) => p + 1) }, "Load more")));
  }
  function GalleriesPage() {
    const location = lib.ReactRouterDOM?.useLocation?.();
    const search = location?.search ?? window.location.search;
    const performerId = new URLSearchParams(search).get("performer");
    const [open, setOpen] = useState(null);
    const [settingsOpen, setSettingsOpen] = useState(false);
    const portal = window.PluginApi?.ReactDOM?.createPortal;
    const dialog = settingsOpen ? /* @__PURE__ */ h(SettingsDialog, { onClose: () => setSettingsOpen(false) }) : null;
    return /* @__PURE__ */ h("div", { className: "kbg-page" }, /* @__PURE__ */ h("button", { className: "btn btn-secondary btn-sm kbg-settings-btn", onClick: () => setSettingsOpen(true) }, "\u2699 Slideshow & Handy settings"), performerId ? /* @__PURE__ */ h(PerformerView, { id: performerId, onOpen: setOpen }) : /* @__PURE__ */ h(HomeView, { onOpen: setOpen }), open && /* @__PURE__ */ h(Slideshow, { gallery: open, onClose: () => setOpen(null) }), dialog && (portal ? portal(dialog, document.body) : dialog));
  }

  const Icon = PluginApi.components?.Icon;
  const faImages = lib.FontAwesomeSolid?.faImages;
  const RouterLink = lib.ReactRouterDOM?.Link;
  PluginApi.register.route(ROUTE, GalleriesPage);
  const NavButton = () => {
    const className = "minimal p-4 p-xl-2 d-flex d-xl-inline-block flex-column justify-content-between align-items-center btn btn-primary";
    const content = /* @__PURE__ */ h(Fragment, null, Icon && faImages ? /* @__PURE__ */ h(Icon, { className: "fa-icon nav-menu-icon d-block d-xl-inline mb-2 mb-xl-0", icon: faImages }) : null, /* @__PURE__ */ h("span", null, "Slideshows"));
    return /* @__PURE__ */ h(
      "div",
      {
        "data-rb-event-key": ROUTE,
        className: "col-4 col-sm-3 col-md-2 col-lg-auto nav-link",
        id: "KenBurnsGalleriesButton"
      },
      RouterLink ? /* @__PURE__ */ h(RouterLink, { to: ROUTE, className }, content) : /* @__PURE__ */ h("a", { href: ROUTE, className }, content)
    );
  };
  PluginApi.patch.before("MainNavBar.MenuItems", (props) => [
    {
      children: /* @__PURE__ */ h(Fragment, null, props.children, /* @__PURE__ */ h(NavButton, null))
    }
  ]);

})();
