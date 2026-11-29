import { useEffect, useRef } from "react";

// Adapted from floodesign's MIT-licensed Cold Email Crowd Hero on 21st.dev:
// https://21st.dev/@floodesign/components/cold-email-crowd-hero
// Its Open Peeps illustrations are CC0. The crowd placement,
// walking loop, target selection and canvas Bézier reach are retained here;
// the signals now represent a venue and live artist coming together.
const ASSET = (id: string) => `/assets/open-peeps/${id}.svg`;
const PEEPS = [
  "381d6479-f5b5-49ca-82f3-474c87c62996", "9df39fca-20db-4273-bf7e-488d04a13321",
  "3c8ee64a-67b3-4a2c-84d5-c665c725e7c5", "3ccafa92-f479-4885-a6fb-0af92993b7f6",
  "735686b6-9bd5-4ab1-9fe6-59c50b5e2eb0", "3f775475-8920-4f55-b7c1-16bf192a0b1f",
  "b56ceaf5-7fb3-40a2-bb1a-d41c547c71ca", "4bd0452d-b321-4488-b57a-0c52dc73ceb1",
  "5d3553c5-a46f-4238-bcb5-02ff60b0f907", "6669baf9-e6d8-476b-abd4-e3d52517aee8",
  "2a2fffcb-9e4e-4610-a2ec-c2c334e29001", "742a5c0b-c77f-4ab3-96eb-dbca387f5ff8",
  "da0b3073-d6fd-46d2-a1f6-747fbfedf2b1", "d9738cd5-9685-47c4-9eab-e004c4d83776",
  "706557e0-8408-4b07-bcab-2968cf4c493e", "45a054f3-181d-4746-983d-12be5078e2f0",
  "38ab3806-883c-4868-9198-a1db96941d06", "6a165ed6-e6e5-4695-9aff-bd2cd51c4b1e",
  "c5d7e55b-3899-4297-8632-a5f6a186ac05", "25b3470e-e046-42f5-9b36-591d37e72d28",
].map(ASSET);

type Walker = {
  element: HTMLDivElement;
  body: HTMLDivElement;
  image: HTMLImageElement;
  x: number;
  y: number;
  width: number;
  height: number;
  depth: number;
  direction: number;
  speed: number;
  phase: number;
  velocity: number;
  state: "walk" | "locked" | "read";
  reached: boolean;
  pixelX: number;
  bob: number;
};

const SIGNALS = [
  { tag: "The place", text: "A room for your guests", reply: "Explore venues" },
  { tag: "Live artist", text: "Hear a style that fits", reply: "Explore artists" },
  { tag: "One brief", text: "Your date and details together", reply: "Plan your event" },
];

export function AnitypeCrowdHero() {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const crowd = root.querySelector<HTMLDivElement>(".anitype-crowd");
    const canvas = root.querySelector<HTMLCanvasElement>(".anitype-crowd-beams");
    const signal = root.querySelector<HTMLDivElement>(".anitype-crowd-signal");
    const signalTag = root.querySelector<HTMLSpanElement>(".anitype-crowd-tag");
    const signalText = root.querySelector<HTMLSpanElement>(".anitype-crowd-text");
    const compose = root.querySelector<HTMLDivElement>(".anitype-crowd-compose");
    const composeTag = root.querySelector<HTMLSpanElement>(".anitype-compose-tag");
    const composeText = root.querySelector<HTMLSpanElement>(".anitype-compose-text");
    if (!crowd || !canvas || !signal || !signalTag || !signalText || !compose || !composeTag || !composeText) return;
    const context = canvas.getContext("2d");
    if (!context) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let seed = 11;
    const random = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const ease = (value: number) => value < .5 ? 4 * value ** 3 : 1 - (-2 * value + 2) ** 3 / 2;
    let width = 0;
    let height = 0;
    let ratio = 1;
    const resize = () => {
      width = root.clientWidth;
      height = root.clientHeight;
      ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(root);

    const walkers: Walker[] = [];
    const place = (person: Walker, anywhere: boolean) => {
      person.y = 33 + random() * 51;
      person.depth = (person.y - 33) / 51;
      person.width = width < 600 ? 58 + person.depth * 68 : width < 1000 ? 78 + person.depth * 90 : 95 + person.depth * 110;
      person.height = person.width * 1.35;
      person.direction = random() < .5 ? 1 : -1;
      person.speed = 4 + random() * 5;
      person.x = anywhere ? -4 + random() * 108 : person.direction > 0 ? -12 : 112;
      person.velocity = 1;
      person.state = "walk";
      person.reached = false;
      person.phase = random() * Math.PI * 2;
      person.bob = 0;
      person.pixelX = width * person.x / 100;
      person.element.className = "anitype-walker";
      person.element.style.cssText = `top:${person.y}%;width:${person.width}px;height:${person.height}px;z-index:${person.y | 0}`;
      person.image.src = PEEPS[(random() * PEEPS.length) | 0];
      person.image.style.transform = `scaleX(${person.direction})`;
      person.image.style.filter = `grayscale(1) opacity(${.3 + person.depth * .4})`;
    };
    // The source uses 42 walkers across a full-width hero. Scale the crowd to
    // the rendered viewport so the same movement stays legible on small screens.
    const walkerCount = width < 600 ? 18 : width < 1000 ? 30 : 42;
    for (let index = 0; index < walkerCount; index++) {
      const element = document.createElement("div");
      element.className = "anitype-walker";
      const body = document.createElement("div");
      body.className = "anitype-walker-body";
      const image = document.createElement("img");
      image.alt = "";
      image.draggable = false;
      image.decoding = "async";
      body.appendChild(image);
      element.appendChild(body);
      crowd.appendChild(element);
      const person = { element, body, image } as Walker;
      place(person, true);
      walkers.push(person);
    }

    let active: Walker | null = null;
    let startedAt = 0;
    let nextAt = .8;
    let dataIndex = 0;
    let side = 1;
    let frame = 0;
    let now = 0;
    let last = performance.now();

    const pick = () => {
      const available = walkers.filter(person =>
        person.state === "walk" && !person.reached && person.y > 45 &&
        person.pixelX > width * .15 && person.pixelX < width * .85 &&
        Math.abs(person.pixelX - width / 2) > 55,
      );
      const preferred = available.filter(person => (person.pixelX - width / 2) * side > 0);
      const list = preferred.length ? preferred : available;
      if (!list.length) return null;
      side = -side;
      return list[(random() * list.length) | 0];
    };
    const start = () => {
      const person = pick();
      if (!person) { nextAt = now + .3; return; }
      active = person;
      startedAt = now;
      nextAt = now + 6.5;
      person.state = "locked";
      person.element.style.zIndex = "200";
      person.image.style.filter = "none";
      const data = SIGNALS[dataIndex++ % SIGNALS.length];
      signalTag.textContent = data.tag;
      signalText.textContent = data.text;
      signal.classList.add("visible");
      composeTag.textContent = "Your event";
      composeText.textContent = "";
      compose.classList.remove("visible");
    };

    // The original 21st.dev component traces a quadratic reach from the centre
    // to the selected person, then sends an envelope along it. Here a musical
    // note travels the same path as the venue/artist pairing is made.
    const drawReach = (person: Walker, age: number) => {
      const headX = person.pixelX;
      const headY = height * person.y / 100 - person.height * .2 + person.bob;
      const originX = width * .5;
      const originY = height * .17;
      const controlX = (originX + headX) / 2;
      const controlY = Math.min(originY, headY) - 30 - Math.abs(headX - originX) * .07;
      const point = (progress: number) => {
        const rest = 1 - progress;
        return [rest * rest * originX + 2 * rest * progress * controlX + progress * progress * headX,
          rest * rest * originY + 2 * rest * progress * controlY + progress * progress * headY];
      };
      const segment = (from: number, to: number) => {
        context.beginPath();
        for (let step = 0; step <= 28; step++) {
          const [x, y] = point(from + (to - from) * step / 28);
          if (step) context.lineTo(x, y); else context.moveTo(x, y);
        }
        context.stroke();
      };
      context.save();
      context.strokeStyle = "#aa80ff";
      context.lineCap = "round";
      if (age < 5.1) {
        context.globalAlpha = .75;
        context.lineWidth = 1.3;
        context.setLineDash([3, 6]);
        context.lineDashOffset = -now * 25;
        segment(0, Math.min(1, age / .7));
        context.setLineDash([]);
      }
      if (age < 3.8) {
        const radius = person.width * .2;
        context.globalAlpha = Math.min(1, age / .5);
        context.lineWidth = 2;
        context.setLineDash([radius * .5, radius * .3]);
        context.beginPath();
        context.arc(headX, headY, radius * (1.6 - .5 * Math.min(1, age)), 0, Math.PI * 2);
        context.stroke();
        context.setLineDash([]);
      }
      if (age >= 2 && age < 3.2) {
        const progress = ease(Math.min(1, (age - 2) / 1.2));
        const [x, y] = point(progress);
        context.shadowColor = "#9c61ff";
        context.shadowBlur = 16;
        context.lineWidth = 4;
        context.globalAlpha = .5;
        segment(Math.max(0, progress - .18), progress);
        context.globalAlpha = 1;
        context.font = "22px Georgia, serif";
        context.fillStyle = "#dbbeff";
        context.fillText("♪", x - 6, y + 7);
      }
      if (age >= 3.2 && age < 4) {
        context.globalAlpha = 1 - (age - 3.2) / .8;
        context.lineWidth = 2;
        context.beginPath();
        context.arc(headX, headY, person.width * (.2 + (age - 3.2) * .32), 0, Math.PI * 2);
        context.stroke();
      }
      if (age >= 4.2 && age < 5) {
        // The reply travels back along the same curve, as in the source. This
        // remains a decorative planning cue and does not claim a booking reply.
        const progress = 1 - ease((age - 4.2) / .8);
        context.globalAlpha = .85;
        context.lineWidth = 3;
        context.shadowColor = "#9c61ff";
        context.shadowBlur = 12;
        segment(progress, Math.min(1, progress + .18));
        const [x, y] = point(progress);
        context.fillStyle = "#dbbeff";
        context.beginPath();
        context.arc(x, y, 4.5, 0, Math.PI * 2);
        context.fill();
      }
      context.restore();
      const halfSignal = Math.min(width / 2, signal.offsetWidth / 2 + 8);
      signal.style.left = `${Math.max(halfSignal, Math.min(width - halfSignal, headX))}px`;
      signal.style.top = `${Math.max(signal.offsetHeight + 8, Math.min(height - 8, headY - person.height * .37))}px`;
    };

    const render = (delta: number) => {
      context.clearRect(0, 0, width, height);
      walkers.forEach(person => {
        const targetVelocity = person.state === "walk" ? 1 : person.state === "locked" ? .3 : 0;
        person.velocity += (targetVelocity - person.velocity) * Math.min(1, delta * 5);
        person.x += person.direction * person.speed * person.velocity * delta;
        if ((person.x > 112 || person.x < -12) && person.state === "walk") place(person, false);
        const sway = Math.sin(now * 4 + person.phase);
        person.bob = -Math.abs(sway) * (1.5 + person.depth * 2) * person.velocity;
        person.pixelX = person.x * width / 100;
        person.body.style.transform = `translate3d(${(person.pixelX - person.width / 2).toFixed(1)}px,${(-person.height / 2 + person.bob).toFixed(1)}px,0) rotate(${(sway * person.velocity).toFixed(2)}deg)`;
      });
      if (!active && now >= nextAt) start();
      if (active) {
        const age = now - startedAt;
        drawReach(active, age);
        const line = SIGNALS[(dataIndex - 1) % SIGNALS.length].text;
        if (age >= .9 && age < 2) {
          compose.classList.add("visible");
          composeText.textContent = line.slice(0, Math.ceil(Math.min(1, (age - .9) / .85) * line.length));
        } else compose.classList.remove("visible");
        if (age > 3.2 && active.state === "locked") {
          active.state = "read";
          active.image.style.filter = "drop-shadow(0 0 14px #aa80ff)";
        }
        if (age > 4) {
          signalText.textContent = SIGNALS[(dataIndex - 1) % SIGNALS.length].reply;
        }
        if (age > 5.1) signal.classList.remove("visible");
        if (age > 5.6) {
          active.state = "walk";
          active.reached = true;
          active.element.style.zIndex = `${active.y | 0}`;
          active.image.style.filter = "grayscale(1) opacity(.65)";
          active = null;
        }
      }
    };
    const loop = (timestamp: number) => {
      const delta = Math.min(.1, Math.max(0, (timestamp - last) / 1000));
      last = timestamp;
      now += delta;
      render(delta);
      frame = requestAnimationFrame(loop);
    };
    const freezeFrame = () => {
      if (active) {
        active.state = "walk";
        active.element.style.zIndex = `${active.y | 0}`;
        active.image.style.filter = "grayscale(1) opacity(.65)";
        active = null;
      }
      walkers.forEach(person => { person.reached = false; });
      now = 2.6;
      start();
      startedAt = 0;
      render(0);
    };
    if (reducedMotion.matches) freezeFrame();
    else frame = requestAnimationFrame(loop);
    const onMotionChange = () => {
      cancelAnimationFrame(frame);
      if (reducedMotion.matches) freezeFrame();
      else { last = performance.now(); frame = requestAnimationFrame(loop); }
    };
    reducedMotion.addEventListener("change", onMotionChange);
    return () => {
      cancelAnimationFrame(frame);
      reducedMotion.removeEventListener("change", onMotionChange);
      observer.disconnect();
      crowd.replaceChildren();
    };
  }, []);

  return <div ref={rootRef} className="anitype-crowd-scene" aria-hidden="true">
    <div className="anitype-crowd" />
    <canvas className="anitype-crowd-beams" />
    <div className="anitype-crowd-compose"><span className="anitype-compose-tag" /><span className="anitype-compose-text" /><i aria-hidden="true" /></div>
    <div className="anitype-crowd-signal"><span className="anitype-crowd-tag" /><span className="anitype-crowd-text" /></div>
  </div>;
}
