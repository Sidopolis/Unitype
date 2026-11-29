import { ArrowRight, CalendarDays, Check, ChevronDown, LoaderCircle, MapPin, Mic2, Music2, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { readBriefSession, readIdSession, sessionKeys, writeBriefSession, writeIdSession, type EventBrief } from "@/lib/session";
import { trpc } from "@/lib/trpc";
import { showcaseArtists, showcaseVenue } from "@/lib/showcase-catalogue";

const showcaseVenues = [showcaseVenue];
const heroCrowd = Array.from({ length: 20 }, (_, index) => ({
  start: (index * 0.61803398875) % 1,
  speed: 0.012 + (index % 5) * 0.0025,
  depth: 0.28 + ((index * 7) % 10) / 14,
  phase: index * 2.399963,
  direction: index % 2 === 0 ? 1 : -1,
}));

const money = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
const todayLocal = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};

export default function MarketplaceHome() {
  const [location, navigate] = useLocation();
  const heroCanvasRef = useRef<HTMLCanvasElement>(null);
  const catalogue = trpc.catalogue.list.useQuery(undefined, { retry: 1, staleTime: 30_000 });
  const currentUser = trpc.auth.me.useQuery();
  const isShowcase = catalogue.isSuccess && catalogue.data.venues.length === 0 && catalogue.data.artists.length === 0;
  const venues = isShowcase ? showcaseVenues : catalogue.data?.venues ?? [];
  const artists = isShowcase ? showcaseArtists : catalogue.data?.artists ?? [];
  const [brief, setBrief] = useState<EventBrief>(() => {
    const saved = readBriefSession();
    return {
      ...saved,
      city: saved.city === "Jaipur" ? "" : saved.city,
      date: saved.date === "2026-11-22" ? "" : saved.date,
      time: saved.time === "18:30–21:30" ? "" : saved.time,
      budget: saved.budget === 45000 ? 0 : saved.budget,
      style: saved.style === "Acoustic" ? "" : saved.style,
    };
  });
  const [selectedVenue, setSelectedVenue] = useState<string | null>(() => readIdSession(sessionKeys.venue));
  const [selectedArtist, setSelectedArtist] = useState<string | null>(() => readIdSession(sessionKeys.artist));
  const [artistSearch, setArtistSearch] = useState("");
  const [budget, setBudget] = useState(brief.budget);

  useEffect(() => {
    if (!catalogue.isSuccess) return;
    if (selectedVenue && !venues.some(venue => venue.id === selectedVenue)) {
      setSelectedVenue(null);
      writeIdSession(sessionKeys.venue, null);
    }
    if (selectedArtist && !artists.some(artist => artist.id === selectedArtist)) {
      setSelectedArtist(null);
      writeIdSession(sessionKeys.artist, null);
    }
  }, [catalogue.isSuccess, catalogue.data, selectedVenue, selectedArtist, venues, artists]);

  useEffect(() => {
    const sectionId = ({ "/venues": "venues", "/artists": "artists", "/how-it-works": "how-it-works" } as Record<string, string>)[location.split("?")[0]];
    if (sectionId) requestAnimationFrame(() => document.getElementById(sectionId)?.scrollIntoView({ block: "start" }));
  }, [location]);

  useEffect(() => {
    const canvas = heroCanvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;

    const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
    let width = 0;
    let height = 0;
    let pixelRatio = 1;
    let frame = 0;
    const startedAt = performance.now();

    const draw = (now: number) => {
      if (!width || !height) return;
      const seconds = motionPreference.matches ? 4.1 : (now - startedAt) / 1000;
      context.clearRect(0, 0, width, height);

      const glow = context.createRadialGradient(width * 0.5, height * 0.38, 2, width * 0.5, height * 0.38, width * 0.48);
      glow.addColorStop(0, "rgba(239, 177, 112, 0.24)");
      glow.addColorStop(1, "rgba(239, 177, 112, 0)");
      context.fillStyle = glow;
      context.fillRect(0, 0, width, height);

      const cycle = 7.2;
      const activeIndex = Math.floor(seconds / cycle) % heroCrowd.length;
      const beat = seconds % cycle;
      let targetX = width * 0.52;
      let targetY = height * 0.73;
      let targetScale = 1;

      heroCrowd.forEach((person, index) => {
        const scale = 0.55 + person.depth * 0.62;
        const travel = ((person.start + seconds * person.speed * person.direction) % 1 + 1) % 1;
        const x = travel * (width + 38) - 19;
        const floor = height * (0.71 + person.depth * 0.19);
        const sway = Math.sin(seconds * 2.2 + person.phase) * 1.5 * scale;
        const isActive = index === activeIndex && beat > 1.2 && beat < 6.4;
        const headX = x + sway;
        const headY = floor - 14 * scale;

        if (isActive) {
          targetX = headX;
          targetY = headY;
          targetScale = scale;
        }

        context.fillStyle = isActive
          ? "rgba(236, 132, 93, 0.94)"
          : `rgba(248, 235, 216, ${0.23 + person.depth * 0.45})`;
        context.beginPath();
        context.arc(headX, headY, 3.2 * scale, 0, Math.PI * 2);
        context.fill();
        context.beginPath();
        context.ellipse(x, floor - 3.8 * scale, 5.2 * scale, 9.2 * scale, sway * 0.025, Math.PI, 0, true);
        context.lineTo(x + 5.2 * scale, floor + 3 * scale);
        context.quadraticCurveTo(x, floor + 6 * scale, x - 5.2 * scale, floor + 3 * scale);
        context.closePath();
        context.fill();
      });

      const originX = width * 0.52;
      const originY = height * 0.44;
      const controlX = (originX + targetX) / 2;
      const controlY = Math.min(originY, targetY) - height * 0.17;
      const progress = motionPreference.matches ? 0.62 : Math.max(0, Math.min(1, (beat - 0.45) / 4.5));
      const pointX = (1 - progress) ** 2 * originX + 2 * (1 - progress) * progress * controlX + progress ** 2 * targetX;
      const pointY = (1 - progress) ** 2 * originY + 2 * (1 - progress) * progress * controlY + progress ** 2 * targetY;

      context.save();
      context.globalAlpha = motionPreference.matches || (beat > 0.45 && beat < 6.5) ? 0.82 : 0.18;
      context.strokeStyle = "rgba(239, 151, 111, 0.72)";
      context.lineWidth = 1.25;
      context.setLineDash([3, 7]);
      context.lineDashOffset = -seconds * 13;
      context.beginPath();
      context.moveTo(originX, originY);
      context.quadraticCurveTo(controlX, controlY, pointX, pointY);
      context.stroke();
      context.setLineDash([]);
      context.shadowColor = "rgba(239, 151, 111, 0.9)";
      context.shadowBlur = 13;
      context.fillStyle = "#f2a27f";
      context.beginPath();
      context.arc(pointX, pointY, 3.1, 0, Math.PI * 2);
      context.fill();
      context.shadowBlur = 0;
      context.strokeStyle = "rgba(246, 193, 153, 0.88)";
      context.lineWidth = 1;
      context.beginPath();
      context.arc(targetX, targetY, (6 + Math.sin(seconds * 2) * 1.5) * targetScale, 0, Math.PI * 2);
      context.stroke();
      context.restore();
    };

    const resize = () => {
      const bounds = canvas.getBoundingClientRect();
      width = bounds.width;
      height = bounds.height;
      pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(width * pixelRatio);
      canvas.height = Math.round(height * pixelRatio);
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      draw(performance.now());
    };

    const animate = (now: number) => {
      draw(now);
      if (!motionPreference.matches) frame = window.requestAnimationFrame(animate);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();
    if (!motionPreference.matches) frame = window.requestAnimationFrame(animate);

    const onMotionChange = () => {
      window.cancelAnimationFrame(frame);
      if (motionPreference.matches) draw(performance.now());
      else frame = window.requestAnimationFrame(animate);
    };
    motionPreference.addEventListener("change", onMotionChange);

    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      motionPreference.removeEventListener("change", onMotionChange);
    };
  }, []);
  const cities = useMemo(() => Array.from(new Set([...venues.map(v => v.city), ...artists.map(a => a.city)])).sort(), [venues, artists]);
  const filteredVenues = useMemo(() => venues.filter(v =>
    (!brief.city || v.city.toLowerCase() === brief.city.toLowerCase()) &&
    v.capacity >= brief.guests,
  ), [venues, brief.city, brief.guests]);
  const filteredArtists = useMemo(() => artists.filter(a =>
    (!brief.city || a.city.toLowerCase() === brief.city.toLowerCase()) &&
    (budget <= 0 || a.pricePaise <= Math.round(budget * 100)) &&
    `${a.name} ${a.genre} ${a.lineup}`.toLowerCase().includes(artistSearch.trim().toLowerCase()),
  ), [artists, brief.city, budget, artistSearch]);

  const updateBrief = (patch: Partial<EventBrief>) => setBrief(current => {
    const next = { ...current, ...patch };
    writeBriefSession(next);
    return next;
  });
  const continueToEvent = () => {
    if (!selectedVenue || !selectedArtist) return;
    writeIdSession(sessionKeys.venue, selectedVenue);
    writeIdSession(sessionKeys.artist, selectedArtist);
    writeBriefSession({ ...brief, budget, style: artists.find(a => a.id === selectedArtist)?.genre ?? brief.style });
    if (!currentUser.data) {
      navigate(`/login?returnTo=${encodeURIComponent("/event/birthday-25")}`);
      return;
    }
    navigate("/event/birthday-25");
  };

  return (
    <div className="marketplace-shell">
      <header className="site-header marketplace-header">
        <a className="wordmark" href="/" aria-label="Rangrez home"><span className="wordmark-mark" aria-hidden="true"><i /><i /><i /><i /></span><span>rangrez</span></a>
        <nav className="desktop-nav" aria-label="Main navigation"><a href="#venues">Venues</a><a href="#artists">Artists</a><a href="#how-it-works">How it works</a></nav>
        <div className="header-actions"><a className="marketplace-login" href={currentUser.data ? "/account" : "/login"}>{currentUser.data ? currentUser.data.name || "Your account" : "Sign in"}</a><a className="primary-button marketplace-header-cta" href="#search">Find your space <ArrowRight size={15} /></a></div>
      </header>

      <main>
        <section className="marketplace-hero section-pad">
          <div className="marketplace-hero-copy">
            <span className="eyebrow"><span className="eyebrow-dot" /> Places and artists, together</span>
            <h1>The right sound<br /><em>changes the room.</em></h1>
            <p>Find a space with character, pair it with live music that fits, and carry both into one clear event brief.</p>
            <div className="marketplace-hero-actions">
              <a className="primary-button hero-primary-cta" href="#search">Build your event brief <ArrowRight size={15} /></a>
              <a className="quiet-link" href="#how-it-works">See how Rangrez works</a>
            </div>
          </div>
          <div className="marketplace-hero-art" aria-hidden="true">
            <div className="hero-art-halo" />
            <div className="hero-art-stage">
              <canvas ref={heroCanvasRef} className="hero-art-canvas" />
              <div className="hero-art-arch"><span /><span /><span /></div>
              <div className="hero-art-lights"><i /><i /><i /><i /><i /><i /><i /></div>
              <div className="hero-art-floor" />
              <div className="hero-art-stage-label"><span>ONE EVENT</span><strong>Room <em>+</em> sound</strong></div>
            </div>
            <div className="hero-art-route"><i /></div>
            <div className="hero-art-card hero-art-card-place">
              <span className="hero-art-card-icon"><MapPin size={15} /></span>
              <span className="hero-art-card-copy"><small>THE PLACE</small><strong>Room with character</strong></span>
              <span className="hero-art-card-index">01</span>
            </div>
            <div className="hero-art-card hero-art-card-music">
              <span className="hero-art-card-icon"><Music2 size={15} /></span>
              <span className="hero-art-card-copy"><small>LIVE ARTIST</small><strong>A sound that fits</strong></span>
              <span className="hero-art-wave"><i /><i /><i /><i /><i /><i /><i /></span>
            </div>
            <span className="hero-art-caption">A good night starts with the right pairing.</span>
          </div>
        </section>

        <section className="marketplace-search section-pad" id="search" aria-labelledby="search-title">
          <div className="marketplace-search-heading"><div><span className="section-kicker">Your event, your way</span><h2 id="search-title">Start with the details.</h2></div><span className="catalogue-status" role="status" aria-live="polite">
            {catalogue.isLoading ? "Loading partner catalogue" : catalogue.isError ? "Catalogue temporarily unavailable" : venues.length + artists.length === 0 ? "No published partners yet" : <><span className="live-dot" aria-hidden="true" /> {venues.length} {venues.length === 1 ? "venue" : "venues"} · {artists.length} {artists.length === 1 ? "artist" : "artists"} listed</>}
          </span></div>
          <div className="marketplace-brief-grid">
            <label><span>Occasion</span><select value={brief.occasion} onChange={e => updateBrief({ occasion: e.target.value })}><option>Birthday</option><option>Anniversary</option><option>Wedding</option><option>Corporate event</option><option>Private party</option><option>Other</option></select><ChevronDown size={14} /></label>
            <label><span>City</span><select value={brief.city} onChange={e => updateBrief({ city: e.target.value })}><option value="">All cities</option>{cities.map(city => <option key={city}>{city}</option>)}</select><ChevronDown size={14} /></label>
            <label><span>Date</span><input type="date" min={todayLocal()} value={brief.date} onChange={e => updateBrief({ date: e.target.value })} /></label>
            <label><span>Guests</span><input type="number" min={1} max={10000} value={brief.guests} onChange={e => updateBrief({ guests: Math.max(1, Number(e.target.value) || 1) })} /></label>
          </div>
        </section>

        <section className="marketplace-listings section-pad" id="venues">
          <div className="section-heading-row"><div><span className="section-kicker">{isShowcase ? "Sample preview · not partner listings" : "Published venues"}</span><h2>Choose the room.</h2></div><span className="listing-count">{catalogue.isSuccess ? `${filteredVenues.length} ${filteredVenues.length === 1 ? "venue" : "venues"}` : ""}</span></div>
          {catalogue.isLoading ? <LoadingState label="Loading partner venues" /> : catalogue.isError ? <QueryError onRetry={() => void catalogue.refetch()} /> : filteredVenues.length ? <div className="live-listing-grid">{filteredVenues.map(venue => {
            const isSelected = selectedVenue === venue.id;
            return <article className={`live-listing-card ${isSelected ? "selected" : ""}`} key={venue.id}>
              <div className="live-listing-art venue-art"><MapPin size={24} /><span>{venue.city}</span></div>
              <div className="live-listing-body"><div className="live-listing-eyebrow">{venue.type} <span>·</span> {venue.area}</div><h3>{venue.name}</h3><p>Suitable for up to {venue.capacity.toLocaleString("en-IN")} guests. Availability and final terms are confirmed with the venue.</p><div className="live-listing-footer"><div><strong>{money(venue.pricePaise)}</strong><small>Starting price · per event</small></div><div className="live-listing-actions"><a className="link-button" href={`/venue/${venue.id}`}>Details <ArrowRight size={14} /></a><Button className={isSelected ? "outline-button" : "primary-button"} onClick={() => setSelectedVenue(isSelected ? null : venue.id)}>{isSelected ? <><Check size={15} /> Selected</> : "Choose venue"}</Button></div></div></div>
            </article>;
          })}</div> : <EmptyCatalogue kind="venues" city={brief.city} />}
        </section>

        <section className="marketplace-artists section-pad" id="artists">
          <div className="section-heading-row"><div><span className="section-kicker">{isShowcase ? "Sample preview · not partner listings" : "Published artists"}</span><h2>Find your sound.</h2></div><label className="artist-budget-filter"><span>Max artist budget · optional</span><div><span>₹</span><input type="number" min={0} step={1000} value={budget || ""} placeholder="No limit" onChange={e => setBudget(Math.max(0, Number(e.target.value) || 0))} /></div></label></div>
          <div className="live-artist-toolbar"><label className="filter-search"><Search size={16} /><input value={artistSearch} onChange={e => setArtistSearch(e.target.value)} placeholder="Search artist, style or lineup" aria-label="Search artists" /></label><span className="listing-count">{catalogue.isSuccess ? `${filteredArtists.length} ${filteredArtists.length === 1 ? "artist" : "artists"}` : ""}</span></div>
          {catalogue.isLoading ? <LoadingState label="Loading partner artists" /> : catalogue.isError ? <QueryError onRetry={() => void catalogue.refetch()} /> : filteredArtists.length ? <div className="live-listing-grid artist-listing-grid">{filteredArtists.map(artist => {
            const isSelected = selectedArtist === artist.id;
            return <article className={`live-listing-card artist-live-card ${isSelected ? "selected" : ""}`} key={artist.id}>
              <div className="live-listing-art artist-art"><Mic2 size={25} /><span>{artist.genre}</span></div>
              <div className="live-listing-body"><div className="live-listing-eyebrow">{artist.city} <span>·</span> {artist.lineup}</div><h3>{artist.name}</h3><p>{artist.genre} performance. Ask about the set, technical needs and date availability before booking.</p><div className="live-listing-footer"><div><strong>{money(artist.pricePaise)}</strong><small>Starting price · per event</small></div><div className="live-listing-actions"><a className="link-button" href={`/artist/${artist.id}`}>Profile <ArrowRight size={14} /></a><Button className={isSelected ? "outline-button" : "primary-button"} onClick={() => setSelectedArtist(isSelected ? null : artist.id)}>{isSelected ? <><Check size={15} /> Selected</> : "Choose artist"}</Button></div></div></div>
            </article>;
          })}</div> : <EmptyCatalogue kind="artists" city={brief.city} />}
        </section>

        <section className="marketplace-continue section-pad" id="how-it-works">
          <div><span className="section-kicker">One brief, one next step</span><h2>Keep the details<br /><em>in one place.</em></h2><p>Your event date, guest count and selections travel together into the availability request.</p></div>
          <div className="event-summary-card"><div className="summary-title"><CalendarDays size={17} /><span>Your event brief</span></div><dl><div><dt>Venue</dt><dd>{venues.find(v => v.id === selectedVenue)?.name ?? "Choose a venue"}</dd></div><div><dt>Artist</dt><dd>{artists.find(a => a.id === selectedArtist)?.name ?? "Choose an artist"}</dd></div><div><dt>City · guests</dt><dd>{brief.city || "Any city"} · {brief.guests}</dd></div><div><dt>Date</dt><dd>{brief.date || "Choose a date"}</dd></div></dl>{isShowcase ? <small className="summary-hint">Sample listings are for browsing only. Real bookings open when partner listings are published.</small> : <><Button className="primary-button full-width" disabled={!selectedVenue || !selectedArtist || !brief.date || currentUser.isLoading} onClick={continueToEvent}>{currentUser.data ? "Continue to event details" : "Sign in to continue"} <ArrowRight size={15} /></Button>{(!selectedVenue || !selectedArtist || !brief.date) && <small className="summary-hint">Choose a published venue and artist, then set your event date.</small>}</>}</div>
        </section>
      </main>
      <footer className="marketplace-footer section-pad"><a className="wordmark small" href="/">rangrez</a><span>Partner listings are published after review. Availability and final pricing are confirmed before payment.</span><a href="/login">Partner sign in</a></footer>
    </div>
  );
}

function LoadingState({ label }: { label: string }) { return <div className="catalogue-message" role="status"><LoaderCircle className="spin" size={18} /> {label}…</div>; }
function QueryError({ onRetry }: { onRetry: () => void }) { return <div className="catalogue-message error" role="alert"><span>We couldn’t load the partner catalogue.</span><button onClick={onRetry}>Try again</button></div>; }
function EmptyCatalogue({ kind, city }: { kind: "venues" | "artists"; city: string }) { return <div className="catalogue-empty"><span className="empty-icon">{kind === "venues" ? <MapPin size={20} /> : <Mic2 size={20} />}</span><div><h3>No published {kind} {city ? `in ${city}` : "yet"}</h3><p>Rangrez only shows partner listings that have been added and reviewed. Try another city, or check back as the catalogue grows.</p></div><a href="/login">Partner sign in <ArrowRight size={14} /></a></div>; }
