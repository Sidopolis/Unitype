import { formatEventDate } from "@shared/dates";
import { ArrowLeft, ArrowRight, CalendarDays, Check, CheckCircle2, Clock3, CreditCard, Info, MapPin, ShieldCheck, Users } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import { SiteChrome, RouteIntro } from "@/components/SiteChrome";
import { Button } from "@/components/ui/button";
import { artists, venue, type Artist } from "@/lib/demo-data";
import {
  readBriefSession,
  readIdSession,
  readBooking,
  writeBooking,
  bookingIdentity,
  emptyBooking,
  accessibleBookingStage,
  stageOrder,
  type BookingStage as Stage,
  type BookingProgress,
  type BookingQuote,
  sessionKeys,
  writeBriefSession,
  type EventBrief,
} from "@/lib/session";
import { trpc } from "@/lib/trpc";

const stageLabels: Record<Stage, string> = {
  event: "Your event",
  availability: "Availability",
  quote: "Quote",
  payment: "Deposit",
  confirmation: "Confirmed",
};

const stageFromLocation = (location: string): Stage =>
  location.startsWith("/confirmation")
    ? "confirmation"
    : location.startsWith("/payment") || location.includes("stage=deposit")
      ? "payment"
      : location.startsWith("/quote")
        ? "quote"
        : location.startsWith("/availability") || location.includes("stage=availability")
          ? "availability"
          : "event";

const pathForStage = (stage: Stage) =>
  stage === "event"
    ? "/event/birthday-25"
    : stage === "availability"
      ? "/availability/birthday-25"
      : stage === "quote"
        ? "/quote/rz-2411"
        : stage === "payment"
          ? "/payment/rz-2411"
          : "/confirmation/rz-2411";

const formatINR = (value: number) => `₹${value.toLocaleString("en-IN")}`;
function quoteTotal(quote: BookingQuote) {
  return (quote.venueFeePaise + quote.artistFeePaise + quote.productionFeePaise + quote.platformFeePaise + quote.taxPaise) / 100;
}

export default function BookingPage() {
  const [location, navigate] = useLocation();
  const requested = stageFromLocation(location + window.location.search);
  const [brief, setBrief] = useState(readBriefSession);
  const selectedArtist = artists.find(item => item.id === readIdSession(sessionKeys.artist)) ?? artists[0];
  const identity = bookingIdentity(brief, venue.id, selectedArtist.id);
  const [progress, setProgress] = useState(() => readBooking(identity));
  const [busy, setBusy] = useState(false);
  const [paymentState, setPaymentState] = useState<"idle" | "failed" | "cancelled">("idle");
  const [error, setError] = useState<string | null>(null);
  const mounted = useRef(false);
  const inFlight = useRef(false);

  const createDraft = trpc.marketplace.createDraft.useMutation();
  const requestAvailability = trpc.marketplace.requestAvailability.useMutation();
  const createQuote = trpc.marketplace.createQuote.useMutation();
  const recordPayment = trpc.marketplace.recordSandboxPayment.useMutation();

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const update = (next: BookingProgress) => {
    if (!mounted.current) return;
    writeBooking(identity, next);
    setProgress(next);
  };

  function changeBrief(next: EventBrief) {
    writeBriefSession(next);
    writeBooking(bookingIdentity(next, venue.id, selectedArtist.id), emptyBooking());
    setBrief(next);
    setProgress(emptyBooking());
    setPaymentState("idle");
    setError(null);
  }

  const stage = accessibleBookingStage(requested, progress);
  useEffect(() => {
    if (requested !== stage) navigate(pathForStage(stage), { replace: true });
  }, [requested, stage, navigate]);

  const go = (next: Stage) => {
    setError(null);
    navigate(pathForStage(next));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const goBack = () => {
    if (stage === "event") navigate("/");
    else go(stageOrder[stageOrder.indexOf(stage) - 1]);
  };

  async function run(action: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      if (mounted.current) setError(err instanceof Error ? err.message : "The request could not be completed. Please retry.");
    } finally {
      inFlight.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  const submitAvailability = () => run(async () => {
    let eventPlanId = progress.eventPlanId;
    if (!eventPlanId) {
      const result = await createDraft.mutateAsync({
        occasion: brief.occasion, city: brief.city, eventDate: brief.date, eventTime: brief.time,
        guestCount: brief.guests, budgetPaise: Math.round(brief.budget * 100), style: brief.style,
        selectedVenueId: venue.id, selectedArtistId: selectedArtist.id,
      });
      if (!mounted.current) return;
      eventPlanId = result.eventPlanId;
      update({ ...progress, eventPlanId });
    }
    await requestAvailability.mutateAsync({ eventPlanId, venueId: venue.id, artistId: selectedArtist.id });
    update({ ...progress, eventPlanId, available: true });
  });

  const reviewQuote = () => run(async () => {
    if (!progress.eventPlanId || !progress.available) return;
    if (!progress.quote || (!progress.bookingId && Date.parse(progress.quote.validUntil) <= Date.now())) {
      const issued = await createQuote.mutateAsync({ eventPlanId: progress.eventPlanId });
      if (!mounted.current) return;
      const quote = { ...issued, validUntil: new Date(issued.validUntil).toISOString() };
      update({ ...progress, quote, accepted: false, bookingId: null });
      setPaymentState("idle");
    }
    go("quote");
  });

  function acceptQuote() {
    if (!progress.quote) return;
    if (!progress.bookingId && Date.parse(progress.quote.validUntil) <= Date.now()) {
      void reviewQuote();
      return;
    }
    update({ ...progress, accepted: true });
    go("payment");
  }

  const pay = (outcome: "success" | "failure" | "cancelled") => run(async () => {
    if (!progress.accepted || !progress.quote || progress.bookingId) return;
    if (Date.parse(progress.quote.validUntil) <= Date.now()) {
      go("quote");
      setError("This quote has expired. Request a new quote to continue.");
      return;
    }
    const result = await recordPayment.mutateAsync({ quoteId: progress.quote.quoteId, outcome });
    if (!mounted.current) return;
    if (result.status === "succeeded" && result.bookingId) {
      update({ ...progress, bookingId: result.bookingId });
    } else {
      setPaymentState(result.status === "cancelled" ? "cancelled" : "failed");
    }
  });
  const restart = () => {
    update(emptyBooking());
    setPaymentState("idle");
    go("event");
  };

  const stageIndex = stageOrder.indexOf(stage);

  return (
    <SiteChrome>
      <section className="booking-page section-pad">
        <div className="booking-top">
          <button className="back-link" onClick={goBack} disabled={busy}>
            <ArrowLeft size={15} /> Back
          </button>
          <div className="booking-progress" aria-label="Booking progress">
            {stageOrder.map((item, index) => (
              <button
                key={item}
                type="button"
                className={`${stage === item ? "current" : ""} ${stageIndex > index ? "done" : ""}`}
                onClick={() => index <= stageIndex && go(item)}
                disabled={busy || index > stageIndex}
              >
                <span>{stageIndex > index ? <Check size={12} /> : index + 1}</span>
                {stageLabels[item]}
              </button>
            ))}
          </div>
          <span className="demo-label">SANDBOX JOURNEY</span>
        </div>

        {error && (
          <div className="payment-error booking-inline-error" role="alert">
            <Info size={15} /> {error} <button className="link-button" onClick={restart}>Start a fresh request</button>
          </div>
        )}

        {stage === "event" && (
          <EventStage
            brief={brief}
            setBrief={changeBrief}
            selectedArtist={selectedArtist}
            venueName={venue.name}
            go={go}
          />
        )}
        {stage === "availability" && (
          <AvailabilityStage
            state={progress.available ? "available" : busy ? "pending" : "draft"}
            submit={submitAvailability}
            review={reviewQuote}
            busy={busy}
            selectedArtist={selectedArtist}
          />
        )}
        {stage === "quote" && progress.quote && <QuoteStage quote={progress.quote} brief={brief} artist={selectedArtist} accept={acceptQuote} busy={busy} />}
        {stage === "payment" && progress.quote && <PaymentStage quote={progress.quote} state={progress.bookingId ? "paid" : paymentState} pay={pay} go={go} busy={busy} />}
        {stage === "confirmation" && progress.quote && progress.bookingId && <ConfirmedBooking quoteId={progress.quote.quoteId} bookingId={progress.bookingId} brief={brief} selectedArtist={selectedArtist} restart={restart} />}
      </section>
    </SiteChrome>
  );
}

function EventStage({
  brief,
  setBrief,
  selectedArtist,
  venueName,
  go,
}: {
  brief: EventBrief;
  setBrief: (brief: EventBrief) => void;
  selectedArtist: Artist;
  venueName: string;
  go: (stage: Stage) => void;
}) {
  return (
    <div className="route-content">
      <RouteIntro
        eyebrow="Step 01 · Your event"
        title="Shape the evening"
        accent="in a few good lines."
        description="One working brief carries your date, guest count and sound into every request and quote."
      />
      <div className="route-two-col">
        <article className="paper-card route-card">
          <div className="route-card-label">
            <span className="demo-label">EVENT BRIEF</span>
            <span className="editable-note">Editable</span>
          </div>
          <h2>{brief.occasion} in {brief.city}</h2>
          <div className="brief-summary">
            <span>
              <MapPin size={15} /> {brief.city}
            </span>
            <span>
              <CalendarDays size={15} /> {formatEventDate(brief.date)}
            </span>
            <span>
              <Users size={15} /> {brief.guests} guests
            </span>
          </div>
          <div className="route-form-grid">
            <label>
              City
              <input value={brief.city} onChange={(event) => setBrief({ ...brief, city: event.target.value })} />
            </label>
            <label>
              Date
              <input type="date" value={brief.date} onChange={(event) => setBrief({ ...brief, date: event.target.value })} />
            </label>
            <label>
              Time slot
              <input value={brief.time} onChange={(event) => setBrief({ ...brief, time: event.target.value })} />
            </label>
            <label>
              Guests
              <input
                type="number"
                min={1}
                value={brief.guests}
                onChange={(event) => setBrief({ ...brief, guests: Number(event.target.value) || 1 })}
              />
            </label>
            <label>
              Style
              <select value={brief.style} onChange={(event) => setBrief({ ...brief, style: event.target.value })}>
                <option>Acoustic</option>
                <option>Indie-folk</option>
                <option>Sufi</option>
              </select>
            </label>
          </div>
        </article>
        <aside className="paper-card route-card">
          <span className="section-kicker">Your picks</span>
          <h3>
            One room.
            <br />
            One good sound.
          </h3>
          <div className="mini-pick">
            <img src={venue.image} alt={`${venueName} rooftop venue`} />
            <span>
              <strong>{venueName}</strong>
              <small>{venue.area}</small>
            </span>
            <CheckCircle2 size={16} />
          </div>
          <div className="mini-pick">
            <img src={selectedArtist.image} alt={`${selectedArtist.name} performing`} />
            <span>
              <strong>{selectedArtist.name}</strong>
              <small>{selectedArtist.role}</small>
            </span>
            <CheckCircle2 size={16} />
          </div>
          <Button className="primary-button full-width" onClick={() => go("availability")}>
            Request availability <ArrowRight size={15} />
          </Button>
        </aside>
      </div>
    </div>
  );
}

function AvailabilityStage({
  state,
  submit,
  review,
  busy,
  selectedArtist,
}: {
  state: "draft" | "pending" | "available";
  submit: () => void;
  review: () => void;
  busy: boolean;
  selectedArtist: Artist;
}) {
  const available = state === "available";
  return (
    <div className="route-content narrow-route">
      <RouteIntro
        eyebrow="Step 02 · Ask the partners"
        title="Check the calendars"
        accent={available ? "both are looking good." : "before we promise anything."}
        description="Availability is a partner response. The request, quote and deposit stay separate until each step is confirmed."
      />
      <div className="status-track route-status">
        <Status label="Draft" active={state === "draft"} done={state !== "draft"} />
        <div className="track-line" />
        <Status label="Checking" active={state === "pending"} done={available} />
        <div className="track-line" />
        <Status label="Available" active={available} done={false} />
      </div>
      <article className="paper-card route-card request-route-card">
        <div className="request-card-top">
          <div className="request-icon">
            <CalendarDays size={20} />
          </div>
          <div>
            <span className="demo-label">AVAILABILITY REQUEST</span>
            <h2>
              {available
                ? "Both partners are available."
                : state === "pending"
                  ? "Checking two calendars…"
                  : "Send one clear request."}
            </h2>
          </div>
        </div>
        <div className="mini-pick">
          <img src={venue.image} alt={`${venue.name} rooftop venue`} />
          <span>
            <strong>{venue.name}</strong>
            <small>{available ? "Demo availability confirmed" : "Date confirmation pending"}</small>
          </span>
          <span className="status-badge available">{available ? "Available" : "Awaiting"}</span>
        </div>
        <div className="mini-pick">
          <img src={selectedArtist.image} alt={`${selectedArtist.name} performing`} />
          <span>
            <strong>{selectedArtist.name}</strong>
            <small>{selectedArtist.role}</small>
          </span>
          <span className="status-badge available">{available ? "Available" : "Awaiting"}</span>
        </div>
        <div className="request-note">
          <Info size={15} /> Demo response includes setup buffer and listed equipment needs.
        </div>
        {available ? (
          <Button className="primary-button" onClick={review} disabled={busy}>
            Review the quote <ArrowRight size={15} />
          </Button>
        ) : (
          <Button className="primary-button" onClick={submit} disabled={busy || state !== "draft"}>
            {state === "pending" || busy ? "Checking…" : "Request availability"} <ArrowRight size={15} />
          </Button>
        )}
      </article>
    </div>
  );
}

function Status({ label, active, done }: { label: string; active: boolean; done: boolean }) {
  return (
    <div className={`status-node ${active ? "active" : ""} ${done ? "done" : ""}`}>
      <span>{done ? <Check size={12} /> : ""}</span>
      <small>{label}</small>
    </div>
  );
}

function QuoteStage({ quote, brief, artist, accept, busy }: { quote: BookingQuote; brief: EventBrief; artist: Artist; accept: () => void; busy: boolean }) {
  return (
    <div className="route-content narrow-route">
      <RouteIntro
        eyebrow="Step 03 · A clear quote"
        title="Everything in the open"
        accent="before you pay."
        description="Reference price, partner terms and the sandbox deposit are separate and itemized."
      />
      <article className="paper-card route-card quote-route-card">
        <div className="quote-topline">
          <div>
            <span className="demo-label">QUOTE · {quote.quoteId}</span>
            <h2>{brief.occasion} at {venue.name}</h2>
            <p>
              <CalendarDays size={14} /> {formatEventDate(brief.date)} · {brief.time} · {brief.city}
            </p>
          </div>
          <div className="expiry-badge">
            <Clock3 size={15} />
            <span>
              Valid until
              <br />
              <strong>{new Date(quote.validUntil).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST</strong>
            </span>
          </div>
        </div>
        {(
          [
            [venue.name, quote.venueFeePaise / 100],
            [artist.name, quote.artistFeePaise / 100],
            ["Production add-on", quote.productionFeePaise / 100],
            ["Rangrez coordination", quote.platformFeePaise / 100],
            ["Taxes", quote.taxPaise / 100],
          ] as const
        ).map(([label, value]) => (
          <div className="quote-line" key={label}>
            <strong>{label}</strong>
            <span>{formatINR(value)}</span>
          </div>
        ))}
        <div className="quote-total">
          <span>Total event estimate</span>
          <strong>{formatINR(quoteTotal(quote))}</strong>
        </div>
        <div className="quote-deposit">
          <span>Due today · sandbox deposit</span>
          <strong>{formatINR(quote.depositPaise / 100)}</strong>
        </div>
        <p className="quote-terms-inline">
          <Info size={14} /> Deposit is 50% of the pre-tax total. The remaining balance is due 48 hours before the event.
        </p>
        <Button className="primary-button full-width" onClick={accept} disabled={busy}>
          {busy ? "Preparing quote…" : Date.parse(quote.validUntil) <= Date.now() ? "Refresh expired quote" : "Accept quote & continue"} <ArrowRight size={15} />
        </Button>
      </article>
    </div>
  );
}

function PaymentStage({
  quote,
  state,
  pay,
  go,
  busy,
}: {
  quote: BookingQuote;
  state: "idle" | "failed" | "cancelled" | "paid";
  pay: (outcome: "success" | "failure" | "cancelled") => void;
  go: (stage: Stage) => void;
  busy: boolean;
}) {
  return (
    <div className="route-content narrow-route">
      <RouteIntro
        eyebrow="Step 04 · Sandbox deposit"
        title="Hold the date"
        accent="not your breath."
        description="No real card, UPI or partner account is connected. This is a safe sandbox simulation."
      />
      <article className="paper-card route-card payment-route-card">
        <div className="sandbox-banner">
          <CreditCard size={16} />
          <strong>Sandbox payment · simulated only</strong>
        </div>
        <div className="payment-amount">
          <span>Deposit due today</span>
          <strong>{formatINR(quote.depositPaise / 100)}</strong>
          <small>for a {formatINR(quoteTotal(quote))} event estimate</small>
        </div>
        <div className="route-form-grid">
          <label>
            Card number
            <input value="4242 4242 4242 4242" readOnly />
          </label>
          <label>
            Expiry
            <input value="12 / 28" readOnly />
          </label>
          <label>
            CVV
            <input value="123" readOnly />
          </label>
        </div>
        {(state === "failed" || state === "cancelled") && (
          <div className="payment-error" role="alert">
            <Info size={15} /> Sandbox payment {state}. Nothing was charged.
          </div>
        )}
        {state === "paid" && (
          <div className="payment-success">
            <CheckCircle2 size={16} /> Deposit recorded in sandbox.{" "}
            <button type="button" onClick={() => go("confirmation")}>
              View confirmation <ArrowRight size={14} />
            </button>
          </div>
        )}
        {state !== "paid" && <div className="payment-actions">
          <Button className="primary-button" onClick={() => pay("success")} disabled={busy}>
            <ShieldCheck size={15} /> {busy ? "Recording…" : "Simulate successful deposit"}
          </Button>
          <button className="link-button" type="button" onClick={() => pay("failure")} disabled={busy}>
            Simulate failure
          </button>
          <button className="link-button" onClick={() => pay("cancelled")} disabled={busy}>Simulate cancellation</button>
        </div>}
      </article>
    </div>
  );
}

function ConfirmedBooking({ quoteId, bookingId, brief, selectedArtist, restart }: {
  quoteId: string; bookingId: string; brief: EventBrief; selectedArtist: Artist; restart: () => void;
}) {
  const receipt = trpc.marketplace.getConfirmation.useQuery({ quoteId, bookingId }, { retry: false });
  if (receipt.isLoading) return <p role="status">Checking your booking receipt…</p>;
  if (receipt.isError || receipt.data?.status !== "confirmed" || receipt.data.bookingId !== bookingId) {
    return <article className="paper-card route-card">
      <h2>Booking receipt unavailable</h2>
      <p>We could not verify this sandbox deposit. Temporary demo bookings can expire when the server restarts.</p>
      <button className="link-button" onClick={() => receipt.refetch()}>Check receipt again</button>
      <Button onClick={restart}>Start a fresh request</Button>
    </article>;
  }
  const schedule = [
    ["Venue access", venue.name],
    ["Setup", `${brief.guests} guest places and performer equipment`],
    ["Sound check", selectedArtist.needs.join(", ")],
    ["Event", `${brief.time} · ${selectedArtist.name} · ${selectedArtist.duration}`],
    ["Wrap-up", "Artist load-out and venue reset"],
  ];
  return (
    <div className="route-content confirmation-route">
      <div className="success-seal">
        <Check size={25} />
      </div>
      <RouteIntro
        eyebrow="Booking confirmed · sandbox demo"
        title="A good evening"
        accent="is taking shape."
        description="Your sandbox deposit is recorded and the date is held in this demo."
      />
      <article className="paper-card route-card">
        <div className="confirmation-card-head">
          <div>
            <span className="demo-label">EVENT SCHEDULE</span>
            <h2>{brief.occasion} in {brief.city}</h2>
            <p>
              <CalendarDays size={14} /> {formatEventDate(brief.date)} · {brief.time} · {brief.city}
            </p>
          </div>
          <span className="confirmed-pill">
            <CheckCircle2 size={14} /> Confirmed
          </span>
        </div>
        <div className="schedule-list">
          {schedule.map(([title, description], index) => (
            <div className="schedule-row" key={title}>
              <span>{index + 1}</span>
              <div>
                <strong>{title}</strong>
                <p>{description}</p>
              </div>
            </div>
          ))}
        </div>
        <div className="confirmation-footer-note">
          <Info size={15} /> Sandbox booking {bookingId} · Payment {receipt.data.paymentId}
        </div>
        <div className="mini-pick">
          <img src={venue.image} alt={`${venue.name} rooftop venue`} />
          <span>
            <strong>{venue.name}</strong>
            <small>{venue.area}</small>
          </span>
          <CheckCircle2 size={16} />
        </div>
        <div className="mini-pick">
          <img src={selectedArtist.image} alt={`${selectedArtist.name} performing`} />
          <span>
            <strong>{selectedArtist.name}</strong>
            <small>{selectedArtist.role}</small>
          </span>
          <CheckCircle2 size={16} />
        </div>
      </article>
    </div>
  );
}
